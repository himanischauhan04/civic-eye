from django.urls import path
from rest_framework.routers import DefaultRouter

from .community_views import (
    CommentDetailView,
    CommentHideView,
    CommentListCreateView,
    EvidenceListView,
    FollowView,
    VoteView,
)
from .moderation_views import ModerationQueueView, ModerationSummaryView
from .stats_views import PublicStatsView
from .views import CategoryListView, ReportViewSet

router = DefaultRouter(trailing_slash=True)
router.include_root_view = False
router.register("reports", ReportViewSet, basename="report")

urlpatterns = [
    path("categories/", CategoryListView.as_view()),
    path("stats/", PublicStatsView.as_view()),
    path("moderation/reports/", ModerationQueueView.as_view()),
    path("moderation/summary/", ModerationSummaryView.as_view()),
    path("reports/<int:report_id>/vote/", VoteView.as_view()),
    path("reports/<int:report_id>/evidence/", EvidenceListView.as_view()),
    path("reports/<int:report_id>/comments/", CommentListCreateView.as_view()),
    path("reports/<int:report_id>/follow/", FollowView.as_view()),
    path("comments/<int:comment_id>/", CommentDetailView.as_view()),
    path("comments/<int:comment_id>/hide/", CommentHideView.as_view(hidden=True)),
    path("comments/<int:comment_id>/unhide/", CommentHideView.as_view(hidden=False)),
    *router.urls,
]
