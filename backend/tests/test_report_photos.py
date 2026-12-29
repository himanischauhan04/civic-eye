"""Adding and removing photos on an existing report (Step 5.5)."""

import pytest
from django.core.files.base import ContentFile
from PIL import Image
from rest_framework.exceptions import PermissionDenied

from reports import services
from reports.images import ProcessedImage
from reports.models import Report, ReportImage, Status
from tests.conftest import auth, make_image
from tests.test_reports_api import make_report

pytestmark = pytest.mark.django_db


def with_photos(report, count):
    """Give a report `count` real photos (positions 0..count-1)."""
    for position in range(count):
        ReportImage.objects.create(
            report=report, position=position, image=ContentFile(make_image().read(), name=f"p{position}.jpg")
        )
    return report


def photos_url(report):
    return f"/api/reports/{report.id}/images/"


def photo_url(report, image):
    return f"/api/reports/{report.id}/images/{image.id}/"


def upload(api, report, *files, field="images"):
    return api.post(photos_url(report), {field: list(files)}, format="multipart")


def files_on_disk(settings):
    return sorted(p.name for p in settings.MEDIA_ROOT.rglob("*") if p.is_file()) if settings.MEDIA_ROOT.exists() else []


def positions(report):
    return list(report.images.order_by("position").values_list("position", flat=True))


# ======================= adding =======================


def test_owner_adds_a_photo(api, user, settings):
    report = with_photos(make_report(user), 1)
    r = upload(auth(api, user), report, make_image())
    assert r.status_code == 201
    assert len(r.data["images"]) == 2
    assert [img["position"] for img in r.data["images"]] == [0, 1]
    assert len(files_on_disk(settings)) == 2
    assert r.data["permissions"]["can_edit"] is True  # the answer is the whole updated report


def test_owner_adds_several_at_once(api, user):
    report = with_photos(make_report(user), 1)
    r = upload(auth(api, user), report, make_image(), make_image(fmt="PNG", name="a.png", content_type="image/png"))
    assert r.status_code == 201 and positions(report) == [0, 1, 2]


def test_can_fill_up_to_five_but_not_beyond(api, user, settings):
    report = with_photos(make_report(user), 3)
    client = auth(api, user)
    assert upload(client, report, make_image(), make_image()).status_code == 201  # now 5
    before = files_on_disk(settings)
    r = upload(client, report, make_image())
    assert r.status_code == 400
    assert "at most 5 photos" in r.data["images"][0] and "0 more" in r.data["images"][0]
    assert report.images.count() == 5
    assert files_on_disk(settings) == before  # a refused upload leaves nothing behind


def test_too_many_for_the_room_left_adds_none_of_them(api, user):
    report = with_photos(make_report(user), 4)
    r = upload(auth(api, user), report, make_image(), make_image())
    assert r.status_code == 400 and "1 more" in r.data["images"][0]
    assert report.images.count() == 4  # not even the first of the two went in


def test_more_than_five_in_one_request_is_refused(api, user):
    report = with_photos(make_report(user), 1)
    r = upload(auth(api, user), report, *[make_image() for _ in range(6)])
    assert r.status_code == 400 and "At most 5" in str(r.data["images"])


def test_a_bad_file_refuses_the_whole_request(api, user, settings):
    report = with_photos(make_report(user), 1)
    from django.core.files.uploadedfile import SimpleUploadedFile

    fake = SimpleUploadedFile("evil.jpg", b"not an image at all", content_type="image/jpeg")
    r = upload(auth(api, user), report, make_image(), fake)
    assert r.status_code == 400 and "not a valid JPEG, PNG or WebP" in str(r.data["images"])
    assert report.images.count() == 1  # the good photo was not added either
    assert len(files_on_disk(settings)) == 1


def test_an_oversize_file_is_refused(api, user, settings):
    settings.MAX_IMAGE_BYTES = 100
    report = with_photos(make_report(user), 1)
    r = upload(auth(api, user), report, make_image(size=(400, 400)))
    assert r.status_code == 400 and "larger than" in str(r.data["images"])


@pytest.mark.parametrize("files", [[], None])
def test_sending_no_photos_is_a_400(api, user, files):
    report = with_photos(make_report(user), 1)
    client = auth(api, user)
    r = client.post(photos_url(report), {"images": files} if files is not None else {}, format="multipart")
    assert r.status_code == 400 and "at least 1 image" in str(r.data["images"]).lower()


def test_the_wrong_field_name_is_a_400(api, user):
    report = with_photos(make_report(user), 1)
    assert upload(auth(api, user), report, make_image(), field="photo").status_code == 400


def test_new_photos_are_cleaned_like_the_first_ones(api, user, settings):
    """Same pipeline as creating a report: re-encoded, GPS and other EXIF gone, random file name."""
    report = with_photos(make_report(user), 1)
    exif = Image.Exif()
    exif[0x010F] = "SecretPhoneMaker"
    r = upload(auth(api, user), report, make_image(exif=exif.tobytes(), name="holiday-gps.jpg"))
    assert r.status_code == 201
    new = report.images.get(position=1)
    assert "holiday-gps" not in new.image.name
    with Image.open(new.image.path) as saved:
        assert not saved.getexif()


def test_positions_continue_after_a_removal(api, user):
    report = with_photos(make_report(user), 3)
    client = auth(api, user)
    middle = report.images.get(position=1)
    assert client.delete(photo_url(report, middle)).status_code == 200
    assert positions(report) == [0, 1]
    assert upload(client, report, make_image()).status_code == 201
    assert positions(report) == [0, 1, 2]


# ======================= removing =======================


def test_owner_removes_a_photo_and_its_file(api, user, settings, django_capture_on_commit_callbacks):
    report = with_photos(make_report(user), 3)
    victim = report.images.get(position=1)
    path = victim.image.path
    with django_capture_on_commit_callbacks(execute=True):
        r = auth(api, user).delete(photo_url(report, victim))
    assert r.status_code == 200
    assert len(r.data["images"]) == 2
    assert not ReportImage.objects.filter(pk=victim.pk).exists()
    import os

    assert not os.path.exists(path)  # the file is really gone from disk
    assert len(files_on_disk(settings)) == 2


def test_the_file_stays_until_the_database_change_commits(api, user, django_capture_on_commit_callbacks):
    report = with_photos(make_report(user), 2)
    victim = report.images.get(position=0)
    import os

    with django_capture_on_commit_callbacks(execute=False) as callbacks:
        assert auth(api, user).delete(photo_url(report, victim)).status_code == 200
    assert os.path.exists(victim.image.path)  # nothing deleted yet: the callback has not run
    assert len(callbacks) == 1


def test_remaining_photos_are_renumbered_from_zero(api, user):
    report = with_photos(make_report(user), 4)
    first_remaining_ids = list(report.images.order_by("position").values_list("id", flat=True))
    auth(api, user).delete(photo_url(report, report.images.get(position=1)))
    rows = list(report.images.order_by("position").values_list("position", "id"))
    assert [p for p, _ in rows] == [0, 1, 2]
    assert [i for _, i in rows] == [
        first_remaining_ids[0],
        first_remaining_ids[2],
        first_remaining_ids[3],
    ]  # order kept


def test_removing_the_first_photo_changes_the_thumbnail(api, user):
    report = with_photos(make_report(user), 2)
    first, second = report.images.order_by("position")
    client = auth(api, user)
    assert client.get("/api/reports/").data["results"][0]["thumbnail"].endswith(first.image.name)
    client.delete(photo_url(report, first))
    assert client.get("/api/reports/").data["results"][0]["thumbnail"].endswith(second.image.name)


def test_the_last_photo_cannot_be_removed(api, user, settings):
    report = with_photos(make_report(user), 1)
    only = report.images.get()
    r = auth(api, user).delete(photo_url(report, only))
    assert r.status_code == 400 and "at least one photo" in r.data["detail"]
    assert report.images.count() == 1 and len(files_on_disk(settings)) == 1


def test_a_photo_of_another_report_or_a_missing_one_is_404(api, user):
    mine = with_photos(make_report(user), 2)
    theirs = with_photos(make_report(user), 2)
    client = auth(api, user)
    assert client.delete(photo_url(mine, theirs.images.first())).status_code == 404
    assert client.delete(f"/api/reports/{mine.id}/images/999999/").status_code == 404
    assert theirs.images.count() == 2


# ======================= who may do it =======================


@pytest.mark.parametrize("who", ["anonymous", "other", "moderator"])
def test_only_the_owner_may_change_photos(api, user, other_user, moderator, who):
    report = with_photos(make_report(user), 2)
    image = report.images.first()
    if who != "anonymous":
        auth(api, {"other": other_user, "moderator": moderator}[who])
    expected = 401 if who == "anonymous" else 403
    assert upload(api, report, make_image()).status_code == expected
    assert api.delete(photo_url(report, image)).status_code == expected
    assert report.images.count() == 2


@pytest.mark.parametrize("status", [Status.UNDER_REVIEW, Status.IN_PROGRESS, Status.RESOLVED])
def test_photos_are_locked_once_the_report_is_not_pending(api, user, status):
    report = with_photos(make_report(user, status=status), 2)
    client = auth(api, user)
    r = upload(client, report, make_image())
    assert r.status_code == 403 and "while it is pending" in str(r.data["detail"])
    assert client.delete(photo_url(report, report.images.first())).status_code == 403
    assert report.images.count() == 2


def test_a_rejected_report_is_a_404_for_everyone_but_owner_and_staff(api, user, other_user):
    report = with_photos(make_report(user, status=Status.REJECTED), 2)
    auth(api, other_user)
    assert upload(api, report, make_image()).status_code == 404
    assert api.delete(photo_url(report, report.images.first())).status_code == 404
    auth(api, user)
    assert upload(api, report, make_image()).status_code == 403  # the owner sees it, but it is not pending


def test_unknown_report_is_404(api, user):
    assert upload(auth(api, user), type("R", (), {"id": 999999})(), make_image()).status_code == 404


# ======================= the rules hold even if a view forgets them =======================


def test_the_service_rechecks_the_status_on_the_fresh_row(user):
    """The view saw PENDING, then a moderator moved it on. The service must not trust the stale copy."""
    report = with_photos(make_report(user), 2)
    stale = Report.objects.get(pk=report.pk)  # still says PENDING
    Report.objects.filter(pk=report.pk).update(status=Status.UNDER_REVIEW)
    processed = ProcessedImage(data=make_image().read(), extension=".jpg")
    with pytest.raises(PermissionDenied):
        services.add_images(stale, user, [processed])
    with pytest.raises(PermissionDenied):
        services.remove_image(stale, user, report.images.first())
    assert report.images.count() == 2


def test_the_service_refuses_someone_elses_report(user, other_user):
    report = with_photos(make_report(user), 2)
    processed = ProcessedImage(data=make_image().read(), extension=".jpg")
    with pytest.raises(PermissionDenied):
        services.add_images(report, other_user, [processed])


def test_patch_still_cannot_touch_photos(api, user):
    report = with_photos(make_report(user), 1)
    r = auth(api, user).patch(f"/api/reports/{report.id}/", {"images": "x"}, format="json")
    assert r.status_code == 400 and report.images.count() == 1


def test_the_new_routes_do_not_break_the_old_ones(api, user):
    report = with_photos(make_report(user), 1)
    assert api.get(f"/api/reports/{report.id}/").status_code == 200
    assert api.get("/api/reports/map/extent/").status_code == 200
    assert api.get("/api/reports/").status_code == 200
