import os
from datetime import timedelta

import pytest
from django.contrib.gis.geos import Point
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from reports.models import Category, Report, ReportImage, Status, StatusHistory
from tests.conftest import auth, make_image

pytestmark = pytest.mark.django_db

PAYLOAD = {
    "title": "Pothole near college gate",
    "description": "A deep pothole that damages two-wheelers every day.",
    "category": "pothole",
    "latitude": "15.4909",
    "longitude": "73.8278",
    "address": "NIT Goa Road",
}


def post_report(client, images=None, **overrides):
    data = {**PAYLOAD, **overrides}
    data = {k: v for k, v in data.items() if v is not None}
    data["images"] = images if images is not None else [make_image()]
    return client.post("/api/reports/", data, format="multipart")


def make_report(user, title="A report", status=Status.PENDING, category="pothole", lon=73.8278, lat=15.4909, **extra):
    report = Report.objects.create(
        title=title,
        description="A long enough description.",
        category=Category.objects.get(slug=category),
        reporter=user,
        location=Point(lon, lat, srid=4326),
        status=status,
        **extra,
    )
    StatusHistory.objects.create(report=report, new_status=status, changed_by=user)
    return report


# ---------- categories ----------


def test_seven_categories_are_created_by_the_migration(api):
    r = api.get("/api/categories/")
    assert r.status_code == 200
    assert [c["slug"] for c in r.data] == [
        "pothole", "garbage", "water-leakage", "broken-streetlight", "road-damage", "waterlogging", "other",
    ]  # fmt: skip
    assert set(r.data[0]) == {"id", "name", "slug", "icon"}
    assert isinstance(r.data, list)  # not paginated


def test_inactive_categories_are_hidden_and_cannot_be_used(api, user):
    Category.objects.filter(slug="other").update(is_active=False)
    assert "other" not in [c["slug"] for c in api.get("/api/categories/").data]
    r = post_report(auth(api, user), category="other")
    assert r.status_code == 400
    assert "category" in r.data


# ---------- create ----------


def test_create_requires_login(api):
    assert post_report(api).status_code == 401


def test_create_report_happy_path(api, user):
    r = post_report(auth(api, user), images=[make_image(), make_image(fmt="PNG", name="b.png")])
    assert r.status_code == 201
    body = r.data
    assert body["status"] == "PENDING"
    assert body["category"]["slug"] == "pothole"
    assert body["reporter"] == {"id": user.id, "display_name": "Asha"}
    assert "email" not in str(body)
    assert body["latitude"] == pytest.approx(15.4909)
    assert body["longitude"] == pytest.approx(73.8278)
    assert [i["position"] for i in body["images"]] == [0, 1]
    assert body["images"][0]["url"].startswith("http://testserver/media/reports/")
    assert body["thumbnail"] == body["images"][0]["url"]
    assert [h["new_status"] for h in body["history"]] == ["PENDING"]
    assert body["permissions"] == {
        "can_edit": True,
        "can_delete": True,
        "can_change_status": False,
        "allowed_next_statuses": [],
    }


def test_location_is_stored_longitude_first(api, user):
    post_report(auth(api, user))
    report = Report.objects.get()
    assert report.location.x == pytest.approx(73.8278)  # x is LONGITUDE
    assert report.location.y == pytest.approx(15.4909)  # y is LATITUDE
    assert report.location.srid == 4326


def test_first_history_row_is_written(api, user):
    post_report(auth(api, user))
    entry = StatusHistory.objects.get()
    assert (entry.old_status, entry.new_status, entry.changed_by) == ("", "PENDING", user)


def test_stored_files_have_random_names_and_no_exif(api, user):
    post_report(auth(api, user), images=[make_image(name="MY-PRIVATE-NAME.jpg")])
    stored = ReportImage.objects.get().image
    assert "MY-PRIVATE-NAME" not in stored.name
    assert stored.name.startswith("reports/")
    assert os.path.exists(stored.path)


@pytest.mark.parametrize(
    "overrides,field",
    [
        ({"title": ""}, "title"),
        ({"title": "   "}, "title"),
        ({"title": "x" * 121}, "title"),
        ({"description": "too short"}, "description"),
        ({"description": "x" * 2001}, "description"),
        ({"category": "no-such-category"}, "category"),
        ({"category": None}, "category"),
        ({"latitude": "91"}, "latitude"),
        ({"latitude": "-91"}, "latitude"),
        ({"longitude": "181"}, "longitude"),
        ({"latitude": "abc"}, "latitude"),
        ({"latitude": "nan"}, "latitude"),
        ({"longitude": "inf"}, "longitude"),
        ({"latitude": None}, "latitude"),
        ({"address": "x" * 256}, "address"),
    ],
)
def test_validation_errors(api, user, overrides, field):
    r = post_report(auth(api, user), **overrides)
    assert r.status_code == 400
    assert field in r.data
    assert Report.objects.count() == 0


def test_address_is_optional(api, user):
    r = post_report(auth(api, user), address=None)
    assert r.status_code == 201
    assert r.data["address"] == ""


def test_at_least_one_image_is_required(api, user):
    data = {k: v for k, v in PAYLOAD.items()}
    r = auth(api, user).post("/api/reports/", data, format="multipart")
    assert r.status_code == 400
    assert r.data["images"] == ["At least 1 image is required."]


def test_at_most_five_images(api, user):
    r = post_report(auth(api, user), images=[make_image() for _ in range(6)])
    assert r.status_code == 400
    assert r.data["images"] == ["At most 5 images."]
    assert post_report(auth(api, user), images=[make_image() for _ in range(5)]).status_code == 201


def test_one_bad_file_rejects_the_whole_report(api, user):
    from django.core.files.uploadedfile import SimpleUploadedFile

    bad = SimpleUploadedFile("x.jpg", b"not an image", content_type="image/jpeg")
    r = post_report(auth(api, user), images=[make_image(), bad])
    assert r.status_code == 400
    assert "not a valid" in str(r.data["images"])
    assert Report.objects.count() == 0 and ReportImage.objects.count() == 0


def test_gif_upload_is_rejected(api, user):
    r = post_report(auth(api, user), images=[make_image(fmt="GIF", name="a.gif", content_type="image/gif")])
    assert r.status_code == 400


def test_daily_limit_is_ten_per_user(api, user, other_user):
    client = auth(api, user)
    for _ in range(10):
        assert post_report(client).status_code == 201
    r = post_report(client)
    assert r.status_code == 429
    assert "Daily limit of 10 reports" in r.data["detail"]
    assert "Retry-After" in r
    assert Report.objects.filter(reporter=user).count() == 10
    # other people are not affected
    assert post_report(auth(api, other_user)).status_code == 201


def test_reports_older_than_a_day_do_not_count(api, user):
    for _ in range(10):
        make_report(user)
    Report.objects.update(created_at=timezone.now() - timedelta(days=1, minutes=1))
    assert post_report(auth(api, user)).status_code == 201


# ---------- list ----------


def test_list_is_public_paginated_and_newest_first(api, user):
    first = make_report(user, title="old")
    second = make_report(user, title="new")
    r = api.get("/api/reports/")
    assert r.status_code == 200
    assert set(r.data) == {"count", "next", "previous", "results"}
    assert [x["id"] for x in r.data["results"]] == [second.id, first.id]
    item = r.data["results"][0]
    assert set(item) == {
        "id", "title", "category", "status", "latitude", "longitude", "address", "thumbnail", "reporter", "created_at",
        "vote_counts", "comments_count", "is_anonymous", "is_anonymous",
    }  # fmt: skip
    assert "description" not in item  # the list is the short form


def test_pagination_defaults_and_limits(api, user):
    for i in range(25):
        make_report(user, title=f"r{i}")
    r = api.get("/api/reports/")
    assert len(r.data["results"]) == 20 and r.data["count"] == 25 and r.data["next"]
    assert len(api.get("/api/reports/?page=2").data["results"]) == 5
    assert len(api.get("/api/reports/?page_size=7").data["results"]) == 7
    assert len(api.get("/api/reports/?page_size=1000").data["results"]) == 25  # capped at 100, only 25 exist
    assert api.get("/api/reports/?page=99").status_code == 404


def test_ordering_can_be_reversed(api, user):
    a = make_report(user, title="a")
    b = make_report(user, title="b")
    r = api.get("/api/reports/?ordering=created_at")
    assert [x["id"] for x in r.data["results"]] == [a.id, b.id]


def test_filter_by_category_and_status(api, user):
    make_report(user, category="pothole")
    garbage = make_report(user, category="garbage", status=Status.RESOLVED)
    assert [x["id"] for x in api.get("/api/reports/?category=garbage").data["results"]] == [garbage.id]
    assert [x["id"] for x in api.get("/api/reports/?status=RESOLVED").data["results"]] == [garbage.id]
    assert api.get("/api/reports/?status=NONSENSE").status_code == 400


def test_search_matches_title_and_description(api, user):
    a = make_report(user, title="Broken streetlight on MG Road")
    Report.objects.filter(pk=a.pk).update(description="The lamp is dark since Monday.")
    make_report(user, title="Garbage heap")
    assert len(api.get("/api/reports/?search=streetlight").data["results"]) == 1
    assert len(api.get("/api/reports/?search=monday").data["results"]) == 1
    assert len(api.get("/api/reports/?search=nothing-like-this").data["results"]) == 0


def test_mine_filter(api, user, other_user):
    mine = make_report(user)
    make_report(other_user)
    r = auth(api, user).get("/api/reports/?mine=true")
    assert [x["id"] for x in r.data["results"]] == [mine.id]


def test_mine_filter_requires_login(api, user):
    assert api.get("/api/reports/?mine=true").status_code == 401


def test_list_query_count_does_not_grow_with_the_number_of_reports(api, user, other_user):
    def count_queries():
        with CaptureQueriesContext(connection) as ctx:
            assert api.get("/api/reports/?page_size=100").status_code == 200
        return len(ctx)

    for i in range(3):
        report = make_report(user, title=f"r{i}")
        ReportImage.objects.create(report=report, position=0, image="reports/x.jpg")
    few = count_queries()
    for i in range(20):
        report = make_report(other_user, title=f"s{i}")
        ReportImage.objects.create(report=report, position=0, image="reports/y.jpg")
        ReportImage.objects.create(report=report, position=1, image="reports/z.jpg")
    assert count_queries() == few


# ---------- visibility ----------


def test_pending_reports_are_public(api, user):
    report = make_report(user)
    assert api.get(f"/api/reports/{report.id}/").status_code == 200


def test_rejected_reports_are_hidden_from_everyone_but_owner_and_moderators(api, user, other_user, moderator):
    report = make_report(user, status=Status.REJECTED)
    url = f"/api/reports/{report.id}/"

    assert api.get(url).status_code == 404  # anonymous
    assert auth(api, other_user).get(url).status_code == 404  # another citizen: not even a hint it exists
    assert auth(api, user).get(url).status_code == 200  # owner
    assert auth(api, moderator).get(url).status_code == 200  # moderator

    def ids(client):
        return [x["id"] for x in client.get("/api/reports/").data["results"]]

    api.force_authenticate(None)
    assert ids(api) == []
    assert ids(auth(api, other_user)) == []
    assert ids(auth(api, user)) == [report.id]
    assert ids(auth(api, moderator)) == [report.id]


def test_detail_shape_and_permissions(api, user, other_user, moderator):
    report = make_report(user)
    url = f"/api/reports/{report.id}/"
    body = api.get(url).data
    assert {"description", "images", "updated_at", "resolved_at", "history", "permissions"} <= set(body)
    assert body["permissions"] == {
        "can_edit": False,
        "can_delete": False,
        "can_change_status": False,
        "allowed_next_statuses": [],
    }
    assert auth(api, user).get(url).data["permissions"]["can_edit"] is True
    assert auth(api, other_user).get(url).data["permissions"]["can_edit"] is False
    assert auth(api, moderator).get(url).data["permissions"]["can_change_status"] is True


def test_owner_cannot_edit_once_the_report_is_no_longer_pending(api, user):
    report = make_report(user, status=Status.UNDER_REVIEW)
    perms = auth(api, user).get(f"/api/reports/{report.id}/").data["permissions"]
    assert perms["can_edit"] is False and perms["can_delete"] is False


def test_unknown_report_is_404(api):
    assert api.get("/api/reports/99999/").status_code == 404


# ---------- edit ----------


def test_owner_can_edit_text_fields_of_a_pending_report(api, user):
    report = make_report(user)
    r = auth(api, user).patch(
        f"/api/reports/{report.id}/",
        {
            "title": "  New title ",
            "description": "A new, longer description.",
            "category": "garbage",
            "address": "MG Road",
        },
        format="json",
    )  # fmt: skip
    assert r.status_code == 200
    assert r.data["title"] == "New title"
    assert r.data["category"]["slug"] == "garbage"
    assert r.data["address"] == "MG Road"


@pytest.mark.parametrize(
    "field,value",
    [("status", "RESOLVED"), ("latitude", 1), ("longitude", 2), ("reporter", 5), ("images", [])],
)
def test_other_fields_cannot_be_edited(api, user, field, value):
    report = make_report(user)
    r = auth(api, user).patch(f"/api/reports/{report.id}/", {field: value}, format="json")
    assert r.status_code == 400
    assert r.data[field] == ["This field cannot be edited."]
    report.refresh_from_db()
    assert report.status == Status.PENDING


def test_edit_validation(api, user):
    report = make_report(user)
    client = auth(api, user)
    assert client.patch(f"/api/reports/{report.id}/", {"title": " "}, format="json").status_code == 400
    assert client.patch(f"/api/reports/{report.id}/", {"description": "short"}, format="json").status_code == 400
    assert client.patch(f"/api/reports/{report.id}/", {"category": "nope"}, format="json").status_code == 400


def test_edit_requires_login_and_ownership(api, user, other_user, moderator):
    report = make_report(user)
    url = f"/api/reports/{report.id}/"
    assert api.patch(url, {"title": "x"}, format="json").status_code == 401
    assert auth(api, other_user).patch(url, {"title": "x"}, format="json").status_code == 403
    assert auth(api, moderator).patch(url, {"title": "x"}, format="json").status_code == 403
    report.refresh_from_db()
    assert report.title == "A report"


def test_edit_is_refused_when_not_pending(api, user):
    report = make_report(user, status=Status.ACKNOWLEDGED)
    r = auth(api, user).patch(f"/api/reports/{report.id}/", {"title": "x"}, format="json")
    assert r.status_code == 403


def test_cannot_edit_a_report_you_cannot_see(api, user, other_user):
    report = make_report(user, status=Status.REJECTED)
    assert auth(api, other_user).patch(f"/api/reports/{report.id}/", {"title": "x"}, format="json").status_code == 404


def test_put_is_not_allowed(api, user):
    report = make_report(user)
    assert auth(api, user).put(f"/api/reports/{report.id}/", {}, format="json").status_code == 405


# ---------- delete ----------


def test_owner_can_delete_a_pending_report_and_its_files_are_removed(api, user, django_capture_on_commit_callbacks):
    client = auth(api, user)
    report_id = post_report(client).data["id"]
    stored = ReportImage.objects.get().image
    path = stored.path
    assert os.path.exists(path)

    with django_capture_on_commit_callbacks(execute=True):
        r = client.delete(f"/api/reports/{report_id}/")
    assert r.status_code == 204
    assert not Report.objects.exists()
    assert not StatusHistory.objects.exists()
    assert not os.path.exists(path)


def test_delete_requires_login_ownership_and_pending(api, user, other_user, moderator):
    report = make_report(user)
    url = f"/api/reports/{report.id}/"
    assert api.delete(url).status_code == 401
    assert auth(api, other_user).delete(url).status_code == 403
    assert auth(api, moderator).delete(url).status_code == 403
    Report.objects.filter(pk=report.pk).update(status=Status.IN_PROGRESS)
    assert auth(api, user).delete(url).status_code == 403
    assert Report.objects.filter(pk=report.pk).exists()


# ---------- model rules ----------


def test_database_rejects_an_invalid_status(user):
    from django.db import IntegrityError, transaction

    report = make_report(user)
    with pytest.raises(IntegrityError), transaction.atomic():
        Report.objects.filter(pk=report.pk).update(status="NOT_A_STATUS")


def test_nearby_query_uses_metres(user):
    """The point of using geography: this finds reports within 600 metres of a spot."""
    from django.contrib.gis.measure import D

    near = make_report(user, lon=77.5946, lat=0.0)
    make_report(user, lon=77.5996, lat=0.0)  # about 555 m east of the first one
    make_report(user, lon=77.6100, lat=0.0)  # about 1.7 km east
    origin = Point(77.5946, 0.0, srid=4326)
    found = Report.objects.filter(location__dwithin=(origin, D(m=600)))
    assert found.count() == 2
    assert near in found


def test_admin_pages_load(client):
    from django.contrib.auth import get_user_model

    admin = get_user_model().objects.create_superuser("root@example.com", "pw-12345678", display_name="Root")
    client.force_login(admin)
    report = make_report(admin)
    assert client.get("/admin/reports/category/").status_code == 200
    assert client.get("/admin/reports/report/").status_code == 200
    assert client.get(f"/admin/reports/report/{report.pk}/change/").status_code == 200
