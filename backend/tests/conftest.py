from io import BytesIO

import pytest
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient


@pytest.fixture(autouse=True)
def clear_throttle_cache():
    """Throttle counters live in the cache; reset them so tests do not affect each other."""
    cache.clear()
    yield
    cache.clear()


@pytest.fixture(autouse=True)
def temp_media(settings, tmp_path):
    """Uploaded photos go to a temporary folder that is deleted after each test."""
    settings.MEDIA_ROOT = tmp_path / "media"


@pytest.fixture
def api():
    return APIClient()


@pytest.fixture
def user(db):
    from django.contrib.auth import get_user_model

    return get_user_model().objects.create_user("asha@example.com", "Str0ng-pass-123", display_name="Asha")


@pytest.fixture
def other_user(db):
    from django.contrib.auth import get_user_model

    return get_user_model().objects.create_user("ravi@example.com", "Str0ng-pass-123", display_name="Ravi")


@pytest.fixture
def moderator(db):
    from django.contrib.auth import get_user_model

    return get_user_model().objects.create_user(
        "mod@example.com", "Str0ng-pass-123", display_name="Mod", role="moderator"
    )


def make_image(fmt="JPEG", size=(64, 48), name="photo.jpg", content_type="image/jpeg", exif=None):
    """Build a small real image in memory, as an upload."""
    image = Image.new("RGB", size, (200, 30, 30))
    buffer = BytesIO()
    kwargs = {"exif": exif} if exif is not None else {}
    image.save(buffer, fmt, **kwargs)
    return SimpleUploadedFile(name, buffer.getvalue(), content_type=content_type)


@pytest.fixture
def image_factory():
    return make_image


def auth(client, user):
    client.force_authenticate(user)
    return client
