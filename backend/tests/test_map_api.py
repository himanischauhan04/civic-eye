import pytest
from django.contrib.gis.geos import Point

from reports.models import Category, Report, Status
from reports.selectors import map_markers, reports_near
from tests.conftest import auth
from tests.test_reports_api import make_report

pytestmark = pytest.mark.django_db

# Everything sits on the equator so distances are easy to reason about:
# 0.001 degrees of longitude is about 111.3 metres there.
LAT = 0.0
LNG = 77.5946


def at(user, east_m=0, **kwargs):
    """Make a report `east_m` metres east of the base point."""
    return make_report(user, lon=LNG + east_m / 111_320, lat=LAT, **kwargs)


# ======================= /api/reports/map/ =======================


def test_map_returns_light_markers_inside_the_box(api, user):
    inside = at(user, title="inside", category="garbage")
    at(user, east_m=5000, title="far away")
    r = api.get(f"/api/reports/map/?bbox={LNG - 0.01},{LAT - 0.01},{LNG + 0.01},{LAT + 0.01}")
    assert r.status_code == 200
    assert r.data["count"] == 1 and r.data["truncated"] is False
    marker = r.data["results"][0]
    assert marker == {
        "id": inside.id,
        "title": "inside",
        "latitude": pytest.approx(LAT),
        "longitude": pytest.approx(LNG),
        "category": "garbage",  # the slug, not an object
        "status": "PENDING",
    }


def test_map_is_public(api, user):
    at(user)
    assert api.get(f"/api/reports/map/?bbox={LNG - 1},{LAT - 1},{LNG + 1},{LAT + 1}").status_code == 200


def test_map_box_edges_follow_the_visible_area(api, user):
    at(user, east_m=100, title="100 m east")
    at(user, east_m=300, title="300 m east")
    box = f"{LNG - 0.001},{LAT - 0.001},{LNG + 0.002},{LAT + 0.001}"  # about 220 m east of the base point
    titles = [m["title"] for m in api.get(f"/api/reports/map/?bbox={box}").data["results"]]
    assert titles == ["100 m east"]


def test_map_filters_by_category_and_status(api, user):
    at(user, title="pothole")
    resolved = at(user, title="fixed garbage", category="garbage", status=Status.RESOLVED)
    box = f"bbox={LNG - 1},{LAT - 1},{LNG + 1},{LAT + 1}"
    assert [m["id"] for m in api.get(f"/api/reports/map/?{box}&category=garbage").data["results"]] == [resolved.id]
    assert [m["id"] for m in api.get(f"/api/reports/map/?{box}&status=RESOLVED").data["results"]] == [resolved.id]
    assert api.get(f"/api/reports/map/?{box}&status=NONSENSE").status_code == 400


def test_map_hides_rejected_reports_like_the_list_does(api, user, other_user, moderator):
    rejected = at(user, status=Status.REJECTED)
    url = f"/api/reports/map/?bbox={LNG - 1},{LAT - 1},{LNG + 1},{LAT + 1}"

    def ids(client):
        return [m["id"] for m in client.get(url).data["results"]]

    api.force_authenticate(None)
    assert ids(api) == []
    assert ids(auth(api, other_user)) == []
    assert ids(auth(api, user)) == [rejected.id]
    assert ids(auth(api, moderator)) == [rejected.id]


@pytest.mark.parametrize(
    "bbox",
    [
        "",
        "1,2,3",
        "1,2,3,4,5",
        "a,b,c,d",
        "nan,0,1,1",
        "inf,0,1,1",
        "-181,0,0,1",
        "0,0,181,1",
        "0,-91,1,1",
        "0,0,1,91",
        "5,0,1,1",  # min lng bigger than max lng
        "0,5,1,1",  # min lat bigger than max lat
        "1,1,1,2",  # zero width
    ],
)
def test_map_rejects_bad_boxes(api, bbox):
    r = api.get(f"/api/reports/map/?bbox={bbox}")
    assert r.status_code == 400
    assert "bbox" in r.data


def test_map_requires_a_box(api):
    r = api.get("/api/reports/map/")
    assert r.status_code == 400 and "bbox" in r.data


def _bulk_reports(user, count):
    category = Category.objects.get(slug="pothole")
    Report.objects.bulk_create(
        Report(
            title=f"r{i}",
            description="A long enough description.",
            category=category,
            reporter=user,
            location=Point(LNG + i / 1_000_000, LAT, srid=4326),
        )
        for i in range(count)
    )


def test_map_stops_at_500_markers_and_says_so(api, user):
    _bulk_reports(user, 501)
    r = api.get(f"/api/reports/map/?bbox={LNG - 1},{LAT - 1},{LNG + 1},{LAT + 1}")
    assert r.data["count"] == 500 and len(r.data["results"]) == 500
    assert r.data["truncated"] is True


def test_map_with_exactly_500_is_not_truncated(api, user):
    _bulk_reports(user, 500)
    r = api.get(f"/api/reports/map/?bbox={LNG - 1},{LAT - 1},{LNG + 1},{LAT + 1}")
    assert r.data["count"] == 500 and r.data["truncated"] is False


def test_map_uses_one_query_whatever_the_number_of_reports(api, user, django_assert_max_num_queries):
    _bulk_reports(user, 50)
    with django_assert_max_num_queries(1):
        r = api.get(f"/api/reports/map/?bbox={LNG - 1},{LAT - 1},{LNG + 1},{LAT + 1}")
    assert r.data["count"] == 50


def test_map_is_not_blocked_by_the_normal_anonymous_limit(api, user):
    at(user)
    url = f"/api/reports/map/?bbox={LNG - 1},{LAT - 1},{LNG + 1},{LAT + 1}"
    assert all(api.get(url).status_code == 200 for _ in range(105))  # the ordinary limit is 100 per minute


# ======================= /api/reports/nearby/ =======================


def nearby(api, radius=None, **extra):
    params = {"lat": LAT, "lng": LNG, **extra}
    if radius is not None:
        params["radius"] = radius
    return api.get("/api/reports/nearby/", params)


def test_nearby_sorts_by_distance_and_reports_metres(api, user):
    far = at(user, east_m=800, title="far")  # created first, but farthest
    near = at(user, east_m=50, title="near")
    middle = at(user, east_m=400, title="middle")
    at(user, east_m=3000, title="too far")
    r = nearby(api)  # default radius is 1000 m
    assert r.status_code == 200
    assert [x["id"] for x in r.data["results"]] == [near.id, middle.id, far.id]
    assert [x["distance_m"] for x in r.data["results"]] == pytest.approx([50, 400, 800], abs=2)
    assert all(isinstance(x["distance_m"], int) for x in r.data["results"])
    assert set(r.data) == {"count", "next", "previous", "results"}
    # same fields as the normal list, plus distance
    assert {"id", "title", "category", "status", "thumbnail", "reporter", "distance_m"} <= set(r.data["results"][0])


def test_nearby_radius_is_respected(api, user):
    at(user, east_m=300, title="inside 500")
    at(user, east_m=700, title="outside 500")
    assert [x["title"] for x in nearby(api, radius=500).data["results"]] == ["inside 500"]
    assert len(nearby(api, radius=1000).data["results"]) == 2


def test_nearby_distance_matches_real_world_metres(api, user):
    # PostGIS measures on the WGS84 spheroid (the real, slightly flattened Earth). Near the equator one degree
    # of latitude is 110.574 km, so 0.009 degrees is 995 m. (A perfect-sphere formula would say 1001 m.)
    make_report(user, lon=LNG, lat=0.009)
    r = nearby(api, radius=2000)
    assert r.data["results"][0]["distance_m"] == pytest.approx(995, abs=2)


def test_nearby_filters_and_pagination(api, user):
    at(user, east_m=10, category="garbage")
    at(user, east_m=20, status=Status.RESOLVED)
    for i in range(3):
        at(user, east_m=30 + i)
    assert len(nearby(api, category="garbage").data["results"]) == 1
    assert len(nearby(api, status="RESOLVED").data["results"]) == 1
    page = nearby(api, page_size=2)
    assert page.data["count"] == 5 and len(page.data["results"]) == 2 and page.data["next"]


def test_nearby_hides_rejected_reports(api, user, other_user):
    at(user, status=Status.REJECTED)
    assert nearby(api).data["count"] == 0
    assert nearby(auth(api, other_user)).data["count"] == 0
    assert nearby(auth(api, user)).data["count"] == 1


@pytest.mark.parametrize(
    "params",
    [
        {},
        {"lat": 10},
        {"lng": 10},
        {"lat": "abc", "lng": 10},
        {"lat": 91, "lng": 10},
        {"lat": 10, "lng": 181},
        {"lat": "nan", "lng": 10},
        {"lat": 10, "lng": 10, "radius": 20001},
        {"lat": 10, "lng": 10, "radius": 0},
        {"lat": 10, "lng": 10, "radius": -5},
        {"lat": 10, "lng": 10, "radius": "far"},
        {"lat": 10, "lng": 10, "radius": "inf"},
    ],
)
def test_nearby_rejects_bad_input(api, params):
    assert api.get("/api/reports/nearby/", params).status_code == 400


def test_nearby_accepts_the_maximum_radius(api, user):
    at(user, east_m=19000)
    assert nearby(api, radius=20000).data["count"] == 1


# ======================= PostGIS =======================


def test_location_column_has_a_spatial_index(db):
    from django.db import connection

    with connection.cursor() as cursor:
        cursor.execute("SELECT indexdef FROM pg_indexes WHERE tablename = 'reports_report'")
        definitions = [row[0] for row in cursor.fetchall()]
    assert any("USING gist" in d and "(location)" in d for d in definitions)


def test_planner_can_use_the_index_for_the_map_and_for_nearby(user):
    from django.contrib.auth.models import AnonymousUser
    from django.db import connection

    _bulk_reports(user, 20)
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL enable_seqscan = off")  # with so few rows Postgres would otherwise skip the index
    box = (LNG - 1, LAT - 1, LNG + 1, LAT + 1)
    # The question is only whether the SPATIAL filter can use the GiST index. So we ask Postgres about the report
    # table alone (`.values("id")`: no joins, no sorting, no counts). With joins in the picture Postgres may
    # legitimately start from another table or walk another index, and its choice depends on table statistics that
    # change from run to run: that made this test fail now and then even though the index was fine.
    plan = map_markers(AnonymousUser(), box).values("id").order_by().explain()
    assert "reports_report_location" in plan, plan
    near_plan = reports_near(AnonymousUser(), LAT, LNG, 500).values("id").order_by().explain()
    assert "reports_report_location" in near_plan, near_plan
