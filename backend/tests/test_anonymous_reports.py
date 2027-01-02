import pytest
from rest_framework.test import APIClient

from reports.models import Category, Report

pytestmark = pytest.mark.django_db
MASKED = {"id": None, "display_name": "Anonymous"}


def as_user(person=None):
    client = APIClient()
    if person:
        client.force_authenticate(person)
    return client


@pytest.fixture
def report(user):
    response = as_user(user).post(
        "/api/reports/",
        {
            "title": "Broken light",
            "description": "The street light has been off for a week.",
            "category": Category.objects.first().slug,
            "latitude": 15.17,
            "longitude": 74.01,
            "is_anonymous": "true",
            "images": [photo()],
        },
        format="multipart",
    )
    assert response.status_code == 201, response.data
    report = Report.objects.get(pk=response.data["id"])
    as_user(user).post(f"/api/reports/{report.pk}/comments/", {"body": "Still dark"})
    return report


def photo():
    from io import BytesIO

    from django.core.files.uploadedfile import SimpleUploadedFile
    from PIL import Image

    buffer = BytesIO()
    Image.new("RGB", (40, 40), "red").save(buffer, "JPEG")
    return SimpleUploadedFile("a.jpg", buffer.getvalue(), content_type="image/jpeg")


def identities(client, report):
    """Every place the API names a person in connection with this report."""
    detail = client.get(f"/api/reports/{report.pk}/").data
    listed = client.get("/api/reports/").data["results"][0]
    nearby = client.get("/api/reports/nearby/?lat=15.17&lng=74.01").data
    nearby = nearby["results"] if isinstance(nearby, dict) else nearby
    comments = client.get(f"/api/reports/{report.pk}/comments/").data
    comments = comments["results"] if isinstance(comments, dict) else comments
    return [
        detail["reporter"],
        listed["reporter"],
        nearby[0]["reporter"],
        detail["history"][0]["changed_by"],
        comments[0]["author"],
    ]


@pytest.mark.parametrize("viewer", [None, "other_user"])
def test_public_cannot_see_the_author(report, viewer, request):
    person = request.getfixturevalue(viewer) if viewer else None
    assert report.is_anonymous
    assert identities(as_user(person), report) == [MASKED] * 5


@pytest.mark.parametrize("viewer", ["user", "moderator"])
def test_owner_and_moderator_see_the_author(report, viewer, request, user):
    client = as_user(request.getfixturevalue(viewer))
    assert [p["id"] for p in identities(client, report)] == [user.pk] * 5


def test_reports_are_named_by_default(report, user):
    Report.objects.filter(pk=report.pk).update(is_anonymous=False)
    assert [p["id"] for p in identities(as_user(), report)] == [user.pk] * 5
