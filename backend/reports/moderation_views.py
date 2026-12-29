"""Staff-only reading: the moderation queue and its counts."""

from django.db.models import Count, Min
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import generics
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.response import Response
from rest_framework.views import APIView

from users.permissions import IsModerator

from . import selectors
from .filters import ReportFilter
from .models import Report, Status
from .serializers import ReportListSerializer


class ModerationQueueView(generics.ListAPIView):
    """Every report, including rejected ones, oldest first so the longest-waiting come up first."""

    permission_classes = [IsModerator]
    serializer_class = ReportListSerializer
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_class = ReportFilter
    search_fields = ["title", "description", "address"]
    ordering_fields = ["created_at", "updated_at"]
    ordering = ["created_at", "id"]

    def get_queryset(self):
        return selectors.base_queryset()


class ModerationSummaryView(APIView):
    """How many reports are in each status, and how long the oldest pending one has been waiting."""

    permission_classes = [IsModerator]

    def get(self, request):
        counts = dict(Report.objects.values_list("status").annotate(n=Count("id")))
        by_status = {status: counts.get(status, 0) for status in Status.values}  # every status, even with 0
        oldest = Report.objects.filter(status=Status.PENDING).aggregate(oldest=Min("created_at"))["oldest"]
        return Response({"total": sum(by_status.values()), "by_status": by_status, "oldest_pending_at": oldest})
