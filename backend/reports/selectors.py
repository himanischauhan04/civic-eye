"""Read-side queries. Everything that decides WHICH reports a person may see lives here."""

from django.contrib.gis.db.models.functions import Distance
from django.contrib.gis.geos import Point, Polygon
from django.contrib.gis.measure import D
from django.db.models import Count, IntegerField, OuterRef, Prefetch, Q, Subquery, Value
from django.db.models.functions import Coalesce

from .models import Comment, Report, ReportImage, Status, StatusHistory, Vote, VoteKind


def _count(model, **filters):
    """A correlated 'how many rows point at this report' number. A subquery (not a join) so counts never multiply."""
    rows = model.objects.filter(report=OuterRef("pk"), **filters).order_by().values("report").annotate(n=Count("pk"))
    return Coalesce(Subquery(rows.values("n"), output_field=IntegerField()), Value(0))


def base_queryset():
    return (
        Report.objects.select_related("category", "reporter")
        .prefetch_related(Prefetch("images", queryset=ReportImage.objects.order_by("position")))
        .annotate(
            votes_still_exists=_count(Vote, kind=VoteKind.STILL_EXISTS),
            votes_already_fixed=_count(Vote, kind=VoteKind.ALREADY_FIXED),
            votes_incorrect=_count(Vote, kind=VoteKind.INCORRECT),
            comments_visible=_count(Comment, is_hidden=False),
        )
    )


def visibility_filter(user):
    """The ONE place that decides which reports a person may see.
    PENDING reports are public. REJECTED ones are visible only to their owner and moderators."""
    if user.is_authenticated and user.is_moderator:
        return Q()  # no restriction
    condition = ~Q(status=Status.REJECTED)
    if user.is_authenticated:
        condition |= Q(reporter=user)
    return condition


def visible_reports(user):
    return base_queryset().filter(visibility_filter(user))


def map_markers(user, bbox):
    """Light rows for the map: no photos, no history. bbox = (min_lng, min_lat, max_lng, max_lat)."""
    area = Polygon.from_bbox(bbox)
    area.srid = 4326
    return (
        Report.objects.filter(visibility_filter(user))
        .filter(location__intersects=area)
        .select_related("category")
        .only("id", "title", "status", "location", "created_at", "category__slug")
        .order_by("-created_at", "-id")
    )


def visible_locations(user):
    """Only the location column, newest first. Used to decide where the map opens."""
    return Report.objects.filter(visibility_filter(user)).only("location").order_by("-created_at", "-id")


def reports_near(user, latitude, longitude, radius_m):
    """Reports within radius_m metres of a point, nearest first. Distances are real metres (geography)."""
    origin = Point(longitude, latitude, srid=4326)  # longitude first
    return (
        visible_reports(user)
        .filter(location__dwithin=(origin, D(m=radius_m)))
        .annotate(distance=Distance("location", origin))
        .order_by("distance", "-created_at", "-id")
    )


def with_history(queryset):
    return queryset.prefetch_related(
        Prefetch(
            "history",
            queryset=StatusHistory.objects.select_related("changed_by").order_by("changed_at", "id"),
        ),
    )
