from django.db import connection
from django.http import JsonResponse


def health(request):
    """Reports whether Django can reach the database and PostGIS."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT PostGIS_Version()")
        postgis_version = cursor.fetchone()[0]
    return JsonResponse({"status": "ok", "database": "ok", "postgis": postgis_version})
