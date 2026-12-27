import pytest
from django.contrib.gis.geos import Point
from django.db import connection

pytestmark = pytest.mark.django_db


def test_health_endpoint_reports_postgis(client):
    response = client.get("/api/health/")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["postgis"]


def test_geography_distance_uses_metres_and_longitude_first():
    # Two points on the same latitude, 0.005 degrees of longitude apart (about 555 m near the equator).
    a = Point(77.5946, 0.0, srid=4326)  # Point(x=longitude, y=latitude)
    b = Point(77.5996, 0.0, srid=4326)
    sql = "SELECT ST_DWithin(ST_GeogFromText(%s), ST_GeogFromText(%s), %s)"
    with connection.cursor() as cursor:
        cursor.execute(sql, [a.ewkt, b.ewkt, 600])
        assert cursor.fetchone()[0] is True
        cursor.execute(sql, [a.ewkt, b.ewkt, 400])
        assert cursor.fetchone()[0] is False
