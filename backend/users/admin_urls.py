from django.urls import path
from rest_framework.routers import DefaultRouter

from reports.stats_views import AdminStatsView

from .admin_views import AdminUserViewSet

router = DefaultRouter(trailing_slash=True)
router.include_root_view = False
router.register("users", AdminUserViewSet, basename="admin-user")

urlpatterns = [path("stats/", AdminStatsView.as_view()), *router.urls]
