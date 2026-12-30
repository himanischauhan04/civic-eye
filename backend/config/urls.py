from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

from .health import health

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", health),
    path("api/auth/", include("users.urls")),
    path("api/admin/", include("users.admin_urls")),
    path("api/", include("reports.urls")),
]

if settings.DEBUG:
    # In development Django serves uploaded photos itself. Production uses Cloudinary (config/storage.py).
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
