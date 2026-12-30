from django.conf import settings
from django.db import connection
from django.http import JsonResponse
from rest_framework.throttling import BaseThrottle


def health(request):
    """Reports whether Django can reach the database and PostGIS."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT PostGIS_Version()")
        postgis_version = cursor.fetchone()[0]
    body = {"status": "ok", "database": "ok", "postgis": postgis_version}
    if settings.HEALTH_SHOW_NETWORK_INFO:
        # Temporary tool for the first deploy: shows which address the rate limiter sees for you, so that
        # NUM_PROXIES can be set correctly. Switch it off (the default) once that is done.
        body["client_ip"] = BaseThrottle().get_ident(request)
        body["x_forwarded_for"] = request.META.get("HTTP_X_FORWARDED_FOR", "")
    return JsonResponse(body)
