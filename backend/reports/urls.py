from django.urls import path
from rest_framework.routers import DefaultRouter

from .moderation_views import ModerationQueueView, ModerationSummaryView
from .views import CategoryListView, ReportViewSet

router = DefaultRouter(trailing_slash=True)
router.include_root_view = False
router.register("reports", ReportViewSet, basename="report")

urlpatterns = [
    path("categories/", CategoryListView.as_view()),
    path("moderation/reports/", ModerationQueueView.as_view()),
    path("moderation/summary/", ModerationSummaryView.as_view()),
    *router.urls,
]
