"""Numbers for the admin dashboard."""

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db.models import Avg, Count, DurationField, ExpressionWrapper, F
from django.db.models.functions import TruncDate
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from users.permissions import IsAdmin

from .models import Category, Report, Status

DEFAULT_DAYS = 30
MAX_DAYS = 90


class AdminStatsView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        try:
            days = int(request.query_params.get("days", DEFAULT_DAYS))
        except ValueError:
            days = DEFAULT_DAYS
        days = min(max(days, 1), MAX_DAYS)

        status_counts = dict(Report.objects.values_list("status").annotate(n=Count("id")))
        by_status = {status: status_counts.get(status, 0) for status in Status.values}

        category_counts = dict(Report.objects.values_list("category_id").annotate(n=Count("id")))
        by_category = [
            {"slug": c.slug, "name": c.name, "count": category_counts.get(c.id, 0)}
            for c in Category.objects.all()  # every category, even with 0 reports
        ]

        # One bar per day, including days with no reports, so the chart has no gaps.
        today = timezone.localdate()
        first_day = today - timedelta(days=days - 1)
        per_day_counts = dict(
            Report.objects.filter(created_at__date__gte=first_day)
            .annotate(day=TruncDate("created_at"))
            .values_list("day")
            .annotate(n=Count("id"))
        )
        per_day = [
            {"date": (day := first_day + timedelta(days=i)).isoformat(), "count": per_day_counts.get(day, 0)}
            for i in range(days)
        ]

        took = ExpressionWrapper(F("resolved_at") - F("created_at"), output_field=DurationField())
        resolved = Report.objects.filter(status=Status.RESOLVED, resolved_at__isnull=False)
        average = resolved.aggregate(average=Avg(took))["average"]

        role_counts = dict(get_user_model().objects.values_list("role").annotate(n=Count("id")))
        roles = {role: role_counts.get(role, 0) for role in ("citizen", "moderator", "admin")}

        return Response(
            {
                "total": sum(by_status.values()),
                "by_status": by_status,
                "by_category": by_category,
                "days": days,
                "per_day": per_day,
                "resolved_count": resolved.count(),
                "average_resolution_hours": round(average.total_seconds() / 3600, 1) if average else None,
                "users": {"total": sum(roles.values()), **roles},
            }
        )
