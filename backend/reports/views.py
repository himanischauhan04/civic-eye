from django.shortcuts import get_object_or_404
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import generics, mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from . import extent, policies, selectors, services
from .filters import MapFilter, ReportFilter
from .models import Category
from .serializers import (
    BBoxQuerySerializer,
    CategorySerializer,
    MapMarkerSerializer,
    NearbyQuerySerializer,
    NearbyReportSerializer,
    ReportCreateSerializer,
    ReportDetailSerializer,
    ReportImagesAddSerializer,
    ReportListSerializer,
    ReportUpdateSerializer,
    StatusChangeSerializer,
)
from .throttles import MapRateThrottle


class CategoryListView(generics.ListAPIView):
    serializer_class = CategorySerializer
    permission_classes = [AllowAny]
    pagination_class = None  # a short fixed list
    queryset = Category.objects.filter(is_active=True)


class ReportViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_class = ReportFilter
    search_fields = ["title", "description"]
    ordering_fields = ["created_at"]
    ordering = ["-created_at", "-id"]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]  # no PUT

    MAP_ACTIONS = ("map_markers", "map_extent", "nearby")
    MAX_MAP_MARKERS = 500

    def get_throttles(self):
        if self.action in self.MAP_ACTIONS:
            return [MapRateThrottle()]  # panning a map sends many requests, so a higher limit than other reads
        return super().get_throttles()

    def get_permissions(self):
        if self.action in ("list", "retrieve", *self.MAP_ACTIONS):
            return [AllowAny()]
        return [IsAuthenticated()]

    def get_queryset(self):
        queryset = selectors.visible_reports(self.request.user)
        if self.action != "list":
            queryset = selectors.with_history(queryset)
        return queryset

    def get_serializer_class(self):
        if self.action == "list":
            return ReportListSerializer
        return ReportDetailSerializer

    def create(self, request, *args, **kwargs):
        serializer = ReportCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        report = services.create_report(user=request.user, **serializer.validated_data)
        return Response(self._detail(report.pk), status=status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        report = self.get_object()  # 404 if this user may not even see it
        if not policies.can_edit(report, request.user):
            raise PermissionDenied("You cannot edit this report. Only the reporter can, and only while it is pending.")
        serializer = ReportUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.update_report(report, **serializer.validated_data)
        return Response(self._detail(report.pk))

    def destroy(self, request, *args, **kwargs):
        report = self.get_object()
        if not policies.can_delete(report, request.user):
            raise PermissionDenied(
                "You cannot delete this report. Only the reporter can, and only while it is pending."
            )
        services.delete_report(report)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"], url_path="status")
    def change_status(self, request, pk=None):
        """Moderators and admins move a report along the workflow. The response is the whole updated report."""
        report = self.get_object()
        if not request.user.is_moderator:
            raise PermissionDenied("Only moderators and admins can change a report's status.")
        serializer = StatusChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        services.change_status(report, request.user, data["status"], data["note"])
        return Response(self._detail(report.pk))

    @action(detail=True, methods=["post"], url_path="images", parser_classes=[MultiPartParser, FormParser])
    def add_images(self, request, pk=None):
        """Adds photos to a pending report. Only the reporter. The response is the whole updated report."""
        report = self.get_object()  # 404 if this user may not even see it
        if not policies.can_edit(report, request.user):
            raise PermissionDenied(services.PHOTO_RULE)
        serializer = ReportImagesAddSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.add_images(report, request.user, serializer.validated_data["images"])
        return Response(self._detail(report.pk), status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["delete"], url_path=r"images/(?P<image_id>[0-9]+)")
    def remove_image(self, request, pk=None, image_id=None):
        """Removes one photo from a pending report (never the last one). Returns the updated report."""
        report = self.get_object()
        if not policies.can_edit(report, request.user):
            raise PermissionDenied(services.PHOTO_RULE)
        image = get_object_or_404(report.images.all(), pk=image_id)  # a photo of some OTHER report is a 404 too
        services.remove_image(report, request.user, image)
        return Response(self._detail(report.pk))

    def _filtered(self, queryset):
        """Applies ?category= and ?status= and turns bad values into a 400."""
        filterset = MapFilter(self.request.query_params, queryset=queryset, request=self.request)
        if not filterset.is_valid():
            raise ValidationError(filterset.errors)
        return filterset.qs

    @action(detail=False, methods=["get"], url_path="map", filter_backends=[])
    def map_markers(self, request):
        """Light markers for the part of the map the user is looking at."""
        query = BBoxQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        markers = self._filtered(selectors.map_markers(request.user, query.validated_data["bbox"]))
        rows = list(markers[: self.MAX_MAP_MARKERS + 1])  # one extra row tells us there are more
        truncated = len(rows) > self.MAX_MAP_MARKERS
        rows = rows[: self.MAX_MAP_MARKERS]
        data = MapMarkerSerializer(rows, many=True).data
        return Response({"count": len(rows), "truncated": truncated, "results": data})

    @action(detail=False, methods=["get"], url_path="map/extent", filter_backends=[])
    def map_extent(self, request):
        """Where the map should open: a box around where the newest visible reports are. bbox is null if none."""
        queryset = self._filtered(selectors.visible_locations(request.user))
        points = [(loc.x, loc.y) for loc in queryset.values_list("location", flat=True)[: extent.SAMPLE_SIZE]]
        box = extent.extent_box(points)
        return Response({"count": queryset.count(), "bbox": list(box) if box else None})

    @action(detail=False, methods=["get"], url_path="nearby", filter_backends=[])
    def nearby(self, request):
        """Reports within a radius (metres) of a point, nearest first."""
        query = NearbyQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        params = query.validated_data
        queryset = self._filtered(selectors.reports_near(request.user, params["lat"], params["lng"], params["radius"]))
        page = self.paginate_queryset(queryset)
        serializer = NearbyReportSerializer(page, many=True, context=self.get_serializer_context())
        return self.get_paginated_response(serializer.data)

    def _detail(self, pk):
        """Re-read the report with all its related rows, so the response matches GET /reports/{id}/."""
        report = selectors.with_history(selectors.visible_reports(self.request.user)).get(pk=pk)
        return ReportDetailSerializer(report, context=self.get_serializer_context()).data
