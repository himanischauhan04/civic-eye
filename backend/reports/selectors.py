"""Read-side queries. Everything that decides WHICH reports a person may see lives here."""

from django.db.models import Prefetch, Q

from .models import Report, ReportImage, Status, StatusHistory


def base_queryset():
    return Report.objects.select_related("category", "reporter").prefetch_related(
        Prefetch("images", queryset=ReportImage.objects.order_by("position")),
    )


def visible_reports(user):
    """PENDING reports are public. REJECTED ones are visible only to their owner and moderators."""
    queryset = base_queryset()
    if user.is_authenticated and user.is_moderator:
        return queryset
    condition = ~Q(status=Status.REJECTED)
    if user.is_authenticated:
        condition |= Q(reporter=user)
    return queryset.filter(condition)


def with_history(queryset):
    return queryset.prefetch_related(
        Prefetch(
            "history",
            queryset=StatusHistory.objects.select_related("changed_by").order_by("changed_at", "id"),
        ),
    )
