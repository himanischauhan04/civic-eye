"""Step 7a: everything that only matters once the app runs on a real server."""

import os
import subprocess
import sys
from pathlib import Path
from unittest import mock

import cloudinary
import pytest
from django.core.cache import cache
from django.core.files.base import ContentFile

from config.dburl import database_from_url
from config.storage import CloudinaryStorage
from reports.models import ReportImage
from tests.conftest import auth, make_image
from tests.test_report_photos import photo_url, photos_url, upload
from tests.test_reports_api import make_report

BACKEND = Path(__file__).resolve().parent.parent


# ---------- DATABASE_URL ----------


def test_database_url_is_split_into_django_settings():
    db = database_from_url(
        "postgresql://neon_user:s3cr3t@ep-cool-123.ap-south-1.aws.neon.tech/civiceye?sslmode=require"
    )
    assert db["ENGINE"] == "django.contrib.gis.db.backends.postgis"
    assert (db["NAME"], db["USER"], db["PASSWORD"]) == ("civiceye", "neon_user", "s3cr3t")
    assert db["HOST"] == "ep-cool-123.ap-south-1.aws.neon.tech"
    assert db["PORT"] == "5432"
    assert db["OPTIONS"] == {"sslmode": "require"}


def test_database_url_decodes_special_characters_and_port():
    db = database_from_url("postgres://me:p%40ss%2Fword@localhost:5433/mydb")
    assert db["PASSWORD"] == "p@ss/word"
    assert db["PORT"] == "5433"
    assert "OPTIONS" not in db


@pytest.mark.parametrize("url", ["mysql://u:p@h/db", "postgres://u:p@h/", "postgres:///db", "not a url"])
def test_bad_database_url_is_refused(url):
    with pytest.raises(ValueError):
        database_from_url(url)


def test_database_error_message_never_contains_the_password():
    with pytest.raises(ValueError) as caught:
        database_from_url("mysql://user:topsecret@host/db")
    assert "topsecret" not in str(caught.value)


# ---------- production settings, judged by Django's own deployment checklist ----------


def run_manage(*args, **extra_env):
    env = {k: v for k, v in os.environ.items() if not k.startswith(("POSTGRES_", "DJANGO_", "DATABASE_"))}
    env.update(extra_env)
    return subprocess.run(
        [sys.executable, "manage.py", *args], cwd=BACKEND, env=env, capture_output=True, text=True, timeout=120
    )


PRODUCTION_ENV = {
    "DJANGO_SECRET_KEY": "x" * 60 + "-a-long-random-production-key-" + "y" * 20,
    "DJANGO_DEBUG": "False",
    "DJANGO_ALLOWED_HOSTS": "civiceye-api.onrender.com",
    "DATABASE_URL": "postgresql://u:p@localhost/db",
    "CORS_ALLOWED_ORIGINS": "https://civiceye.vercel.app",
}


def test_django_deployment_checklist_has_no_security_warnings():
    result = run_manage("check", "--deploy", **PRODUCTION_ENV)
    output = result.stdout + result.stderr
    # (A GDAL version note, gis.W001, depends on the machine's GDAL and is not a settings problem.)
    assert "security.W" not in output, output
    assert "security.E" not in output, output


def test_check_catches_an_insecure_setup():
    """Proves the test above can fail: with debug on and a weak key the checklist complains."""
    result = run_manage("check", "--deploy", **{**PRODUCTION_ENV, "DJANGO_DEBUG": "True", "DJANGO_SECRET_KEY": "short"})
    assert "security.W" in result.stdout + result.stderr


def test_production_values_are_what_we_expect():
    code = (
        "import django, json; django.setup(); from django.conf import settings as s; "
        "print(json.dumps([s.SECURE_SSL_REDIRECT, s.SESSION_COOKIE_SECURE, s.CSRF_COOKIE_SECURE, "
        "s.REFRESH_COOKIE_SECURE, s.CSRF_TRUSTED_ORIGINS, s.STORAGES['default']['BACKEND'], "
        "s.DATABASES['default']['HOST']]))"
    )
    env = {
        **PRODUCTION_ENV,
        "CLOUDINARY_URL": "cloudinary://key:secret@democloud",
        "DJANGO_SETTINGS_MODULE": "config.settings",
    }
    result = run_manage("shell", "-c", code, **env)
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip().splitlines()[-1] == (
        '[true, true, true, true, ["https://civiceye.vercel.app"], "config.storage.CloudinaryStorage", "localhost"]'
    )


def test_missing_secret_key_stops_the_server_from_starting():
    result = run_manage("check", **{k: v for k, v in PRODUCTION_ENV.items() if k != "DJANGO_SECRET_KEY"})
    assert result.returncode != 0
    assert "DJANGO_SECRET_KEY" in result.stderr


# ---------- health check ----------


@pytest.mark.django_db
def test_health_hides_network_details_by_default(client):
    assert "client_ip" not in client.get("/api/health/").json()


@pytest.mark.django_db
def test_health_can_show_which_address_the_rate_limiter_sees(client, settings):
    settings.HEALTH_SHOW_NETWORK_INFO = True
    settings.REST_FRAMEWORK = {**settings.REST_FRAMEWORK, "NUM_PROXIES": 2}
    body = client.get("/api/health/", HTTP_X_FORWARDED_FOR="203.0.113.7, 10.0.0.1, 10.0.0.2").json()
    assert body["client_ip"] == "10.0.0.1"  # 2nd from the right: you must set NUM_PROXIES to match your setup
    assert body["x_forwarded_for"] == "203.0.113.7, 10.0.0.1, 10.0.0.2"


@pytest.mark.django_db
def test_health_is_not_redirected_to_https(client, settings):
    settings.SECURE_SSL_REDIRECT = True
    assert client.get("/api/health/").status_code == 200  # the host's own check speaks plain HTTP


# ---------- rate limiting behind proxies ----------


def login_attempts(api, count, forwarded):
    codes = []
    for i in range(count):
        r = api.post(
            "/api/auth/login/",
            {"email": "nobody@example.com", "password": "wrong-password-1"},
            format="json",
            HTTP_X_FORWARDED_FOR=forwarded(i),
        )
        codes.append(r.status_code)
    return codes


@pytest.mark.django_db
def test_faking_the_left_of_forwarded_for_does_not_dodge_the_limit(api, settings):
    settings.REST_FRAMEWORK = {**settings.REST_FRAMEWORK, "NUM_PROXIES": 1}
    codes = login_attempts(api, 12, lambda i: f"198.51.100.{i}, 9.9.9.9")  # attacker invents new addresses
    assert 429 in codes
    # A different real visitor (a different address added by our own proxy) still gets through.
    other = login_attempts(api, 1, lambda i: "198.51.100.1, 9.9.9.8")
    assert other == [401]


@pytest.mark.django_db
def test_without_proxies_the_header_is_ignored(api):
    cache.clear()
    codes = login_attempts(api, 12, lambda i: f"198.51.100.{i}")
    assert 429 in codes


# ---------- Cloudinary storage ----------


@pytest.fixture
def cloud(settings):
    cloudinary.config(cloud_name="democloud", api_key="k", api_secret="s")
    settings.STORAGES = {
        **settings.STORAGES,
        "default": {"BACKEND": "config.storage.CloudinaryStorage"},
    }
    with (
        mock.patch("cloudinary.uploader.upload") as upload_mock,
        mock.patch("cloudinary.uploader.destroy") as destroy_mock,
    ):
        yield upload_mock, destroy_mock


def test_storage_uploads_without_the_extension_in_the_id(cloud):
    upload_mock, _ = cloud
    name = CloudinaryStorage().save("reports/2026/abc123.jpg", ContentFile(b"data"))
    assert name == "reports/2026/abc123.jpg"
    kwargs = upload_mock.call_args.kwargs
    assert kwargs["public_id"] == "reports/2026/abc123"
    assert kwargs["overwrite"] is False and kwargs["unique_filename"] is False


def test_storage_url_is_https_and_keeps_the_format():
    cloudinary.config(cloud_name="democloud", api_key="k", api_secret="s")
    url = CloudinaryStorage().url("reports/2026/abc123.webp")
    assert url == "https://res.cloudinary.com/democloud/image/upload/v1/reports/2026/abc123.webp"


def test_storage_delete_removes_the_cloud_copy(cloud):
    _, destroy_mock = cloud
    CloudinaryStorage().delete("reports/2026/abc123.png")
    assert destroy_mock.call_args.args == ("reports/2026/abc123",)
    assert destroy_mock.call_args.kwargs["invalidate"] is True


def test_storage_never_claims_a_name_is_taken():
    assert CloudinaryStorage().exists("anything.jpg") is False


@pytest.mark.django_db
def test_photo_add_and_remove_go_through_the_cloud(api, user, cloud, django_capture_on_commit_callbacks):
    upload_mock, destroy_mock = cloud
    report = make_report(user)
    for position in range(2):
        ReportImage.objects.create(
            report=report, position=position, image=ContentFile(make_image().read(), name=f"p{position}.jpg")
        )
    assert upload_mock.call_count == 2

    r = upload(auth(api, user), report, make_image())
    assert r.status_code == 201
    assert upload_mock.call_count == 3
    urls = [img["url"] for img in r.data["images"]]
    assert all(u.startswith("https://res.cloudinary.com/democloud/image/upload/") for u in urls), urls

    image = report.images.first()
    with django_capture_on_commit_callbacks(execute=True):
        assert auth(api, user).delete(photo_url(report, image)).status_code == 200
    assert destroy_mock.call_count == 1  # the cloud copy is deleted only after the database change committed
    assert photos_url(report)
