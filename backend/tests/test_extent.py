import pytest

from reports.extent import MIN_SPAN, TRIM_FROM, extent_box, percentile
from reports.models import Status
from tests.conftest import auth
from tests.test_reports_api import make_report

# ======================= the pure function =======================


def test_no_points_means_no_box():
    assert extent_box([]) is None


def test_percentile_interpolates_between_neighbours():
    assert percentile([5], 0.9) == 5
    assert percentile([0, 10], 0.5) == 5
    assert percentile([0, 10, 20, 30, 40], 0.25) == 10
    assert percentile([0, 10, 20, 30, 40], 1.0) == 40


def test_one_point_gets_the_minimum_box_around_it():
    west, south, east, north = extent_box([(73.8278, 15.4909)])
    assert east - west == pytest.approx(MIN_SPAN, abs=1e-5)
    assert north - south == pytest.approx(MIN_SPAN, abs=1e-5)
    assert (west + east) / 2 == pytest.approx(73.8278, abs=1e-5)
    assert (south + north) / 2 == pytest.approx(15.4909, abs=1e-5)


def test_the_box_covers_ordinary_spread_with_a_margin():
    points = [(73.80 + i * 0.01, 15.40 + i * 0.01) for i in range(11)]  # 73.80..73.90 and 15.40..15.50
    west, south, east, north = extent_box(points)
    assert west < 73.81 and east > 73.89  # the 10th to 90th percentile is 73.81 to 73.89, plus padding
    assert south < 15.41 and north > 15.49
    assert west > 73.79 and east < 73.91  # but it does not run off into nowhere


def test_with_few_reports_every_one_is_inside_the_box():
    points = [(73.82, 15.49), (73.90, 15.55)]
    assert len(points) < TRIM_FROM
    west, south, east, north = extent_box(points)
    for lng, lat in points:
        assert west <= lng <= east and south <= lat <= north


def test_one_far_away_report_does_not_stretch_the_box():
    city = [(73.82 + i * 0.001, 15.49 + i * 0.001) for i in range(20)]
    west, south, east, north = extent_box(city + [(2.35, 48.85)])  # one report in Paris
    assert east - west < 0.1 and north - south < 0.1
    assert 73.8 < west < east < 73.9


def test_the_box_stays_inside_the_world():
    west, south, east, north = extent_box([(179.999, 89.999)])
    assert east <= 180 and north <= 90 and west < east and south < north


# ======================= GET /api/reports/map/extent/ =======================

URL = "/api/reports/map/extent/"


@pytest.mark.django_db
def test_extent_is_public_and_null_when_there_are_no_reports(api):
    r = api.get(URL)
    assert r.status_code == 200
    assert r.data == {"count": 0, "bbox": None}


@pytest.mark.django_db
def test_extent_wraps_the_reports(api, user):
    make_report(user, lon=73.80, lat=15.40)
    make_report(user, lon=73.90, lat=15.50)
    r = api.get(URL)
    west, south, east, north = r.data["bbox"]
    assert r.data["count"] == 2
    assert west <= 73.80 and east >= 73.90 and south <= 15.40 and north >= 15.50


@pytest.mark.django_db
def test_extent_follows_the_category_filter(api, user):
    make_report(user, lon=73.80, lat=15.40, category="pothole")
    make_report(user, lon=10.0, lat=50.0, category="garbage")
    r = api.get(URL + "?category=garbage")
    assert r.data["count"] == 1
    west, south, east, north = r.data["bbox"]
    assert 9.9 < west < east < 10.1 and 49.9 < south < north < 50.1


@pytest.mark.django_db
def test_extent_follows_the_status_filter_and_rejects_a_bad_status(api, user):
    make_report(user, lon=73.80, lat=15.40, status=Status.RESOLVED)
    assert api.get(URL + "?status=PENDING").data == {"count": 0, "bbox": None}
    assert api.get(URL + "?status=RESOLVED").data["count"] == 1
    assert api.get(URL + "?status=NOPE").status_code == 400


@pytest.mark.django_db
def test_extent_ignores_rejected_reports_unless_you_may_see_them(api, user, other_user, moderator):
    make_report(user, lon=73.80, lat=15.40, status=Status.REJECTED)
    assert api.get(URL).data["bbox"] is None  # anonymous
    auth(api, other_user)
    assert api.get(URL).data["bbox"] is None  # someone else
    auth(api, user)
    assert api.get(URL).data["count"] == 1  # the owner
    auth(api, moderator)
    assert api.get(URL).data["count"] == 1  # a moderator


@pytest.mark.django_db
def test_extent_only_looks_at_the_newest_reports(api, user, monkeypatch):
    monkeypatch.setattr("reports.extent.SAMPLE_SIZE", 3)
    make_report(user, lon=10.0, lat=50.0)  # oldest: outside the sample
    for i in range(3):
        make_report(user, lon=73.82 + i * 0.001, lat=15.49)
    r = api.get(URL)
    west, _, east, _ = r.data["bbox"]
    assert r.data["count"] == 4  # count is everything that matches
    assert 73.8 < west < east < 73.9  # the box comes from the newest 3 only


@pytest.mark.django_db
def test_extent_does_not_clash_with_report_ids_or_the_map(api, user):
    report = make_report(user)
    assert api.get(f"/api/reports/{report.id}/").status_code == 200
    assert api.get("/api/reports/map/?bbox=73,15,74,16").status_code == 200


@pytest.mark.django_db
def test_extent_uses_one_query_pair(api, user, django_assert_max_num_queries):
    for i in range(5):
        make_report(user, lon=73.8 + i * 0.01)
    with django_assert_max_num_queries(2):  # one for the points, one for the count
        assert api.get(URL).status_code == 200
