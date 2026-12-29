"""Admin-only user management: see everyone, change roles."""

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import mixins, serializers, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.filters import OrderingFilter, SearchFilter

from .permissions import IsAdmin

User = get_user_model()


class AdminUserSerializer(serializers.ModelSerializer):
    reports_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = User
        fields = ["id", "email", "display_name", "role", "is_active", "date_joined", "reports_count"]
        read_only_fields = ["id", "email", "display_name", "is_active", "date_joined", "reports_count"]


class AdminUserViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet
):
    """GET the list or one user; PATCH {"role": "..."} to change a role. Nothing else can be changed here."""

    permission_classes = [IsAdmin]
    serializer_class = AdminUserSerializer
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ["role"]
    search_fields = ["email", "display_name"]
    ordering_fields = ["date_joined", "email"]
    ordering = ["-date_joined", "-id"]
    http_method_names = ["get", "patch", "head", "options"]

    def get_queryset(self):
        return User.objects.annotate(reports_count=Count("reports"))

    @transaction.atomic
    def perform_update(self, serializer):
        user = serializer.instance
        if user.pk == self.request.user.pk:
            # Also guarantees there is always an admin left: the person acting is one.
            raise PermissionDenied("You cannot change your own role. Ask another admin.")
        serializer.save()
