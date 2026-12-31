import re

import pytest
from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

User = get_user_model()
pytestmark = pytest.mark.django_db

REGISTER = {"email": "New@Example.com", "display_name": "New User", "password": "Str0ng-pass-123"}


def csrf_client():
    """A client that enforces CSRF like a real browser, and has fetched its csrftoken cookie."""
    client = APIClient(enforce_csrf_checks=True)
    client.get("/api/auth/csrf/")
    return client


def with_csrf(client):
    return {"HTTP_X_CSRFTOKEN": client.cookies["csrftoken"].value}


def login(client, email="asha@example.com", password="Str0ng-pass-123"):
    return client.post("/api/auth/login/", {"email": email, "password": password}, format="json")


# ---- register ----


def test_register_creates_unverified_user_and_sends_a_code_but_no_login(api, mailoutbox):
    r = api.post("/api/auth/register/", REGISTER, format="json")
    assert r.status_code == 201
    assert r.data["email"] == "new@example.com"
    assert "access" not in r.data and "user" not in r.data
    assert settings.REFRESH_COOKIE_NAME not in r.cookies
    user = User.objects.get(email="new@example.com")
    assert user.role == "citizen"
    assert user.email_verified is False
    assert len(mailoutbox) == 1


def test_refresh_cookie_flags_after_verifying(api, mailoutbox):
    api.post("/api/auth/register/", REGISTER, format="json")
    code = re.search(r"\b(\d{6})\b", mailoutbox[0].body).group(1)
    r = api.post("/api/auth/verify-email/", {"email": "new@example.com", "code": code}, format="json")
    cookie = r.cookies[settings.REFRESH_COOKIE_NAME]
    assert cookie["httponly"]
    assert cookie["path"] == "/api/auth/"
    assert cookie["samesite"] == "Lax"
    assert "refresh" not in r.data  # the refresh token must never appear in the JSON body


def test_register_ignores_role_in_body(api):
    r = api.post("/api/auth/register/", {**REGISTER, "role": "admin"}, format="json")
    assert r.status_code == 201
    assert User.objects.get(email="new@example.com").role == "citizen"


def test_register_duplicate_email_any_case(api, user):
    r = api.post("/api/auth/register/", {**REGISTER, "email": "ASHA@example.com"}, format="json")
    assert r.status_code == 400
    assert "email" in r.data


@pytest.mark.parametrize("password", ["short1", "password123", "12345678901"])
def test_register_rejects_weak_passwords(api, password):
    r = api.post("/api/auth/register/", {**REGISTER, "password": password}, format="json")
    assert r.status_code == 400
    assert "password" in r.data


def test_register_rejects_password_similar_to_email(api):
    r = api.post("/api/auth/register/", {**REGISTER, "password": "new@example.com"}, format="json")
    assert r.status_code == 400


def test_register_requires_fields(api):
    r = api.post("/api/auth/register/", {}, format="json")
    assert r.status_code == 400
    assert set(r.data) == {"email", "display_name", "password"}


# ---- login ----


def test_login_success(api, user):
    r = login(api, email="ASHA@example.com")
    assert r.status_code == 200
    assert r.data["user"]["id"] == user.id
    assert settings.REFRESH_COOKIE_NAME in r.cookies


def test_login_wrong_password_and_unknown_user_look_identical(api, user):
    wrong = login(api, password="nope-nope-nope")
    unknown = login(api, email="ghost@example.com")
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.data == unknown.data == {"detail": "Invalid email or password."}


def test_inactive_user_cannot_login(api, user):
    user.is_active = False
    user.save()
    assert login(api).status_code == 401


def test_login_is_rate_limited(api, user):
    codes = [login(api, password="wrong-wrong-1").status_code for _ in range(11)]
    assert codes[:10] == [401] * 10
    assert codes[10] == 429


# ---- me ----


def test_me_requires_login(api):
    r = api.get("/api/auth/me/")
    assert r.status_code == 401


def test_me_with_access_token(api, user):
    access = login(api).data["access"]
    r = APIClient().get("/api/auth/me/", HTTP_AUTHORIZATION=f"Bearer {access}")
    assert r.status_code == 200
    assert r.data["email"] == "asha@example.com"


def test_me_rejects_garbage_token(api):
    r = api.get("/api/auth/me/", HTTP_AUTHORIZATION="Bearer not-a-token")
    assert r.status_code == 401


def test_patch_me_changes_display_name_only(api, user):
    access = login(api).data["access"]
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
    r = client.patch(
        "/api/auth/me/", {"display_name": "  Asha K  ", "role": "admin", "email": "x@y.com"}, format="json"
    )
    assert r.status_code == 200
    user.refresh_from_db()
    assert user.display_name == "Asha K"
    assert user.role == "citizen"
    assert user.email == "asha@example.com"


def test_me_cannot_be_deleted_or_replaced(api, user):
    access = login(api).data["access"]
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
    assert client.delete("/api/auth/me/").status_code == 405
    assert client.put("/api/auth/me/", {}, format="json").status_code == 405


# ---- refresh and logout (cookie + CSRF) ----


def test_refresh_requires_csrf_token(user):
    client = csrf_client()
    login(client)
    r = client.post("/api/auth/refresh/")  # no X-CSRFToken header
    assert r.status_code == 403


def test_refresh_without_cookie_is_401(user):
    client = csrf_client()
    r = client.post("/api/auth/refresh/", **with_csrf(client))
    assert r.status_code == 401


def test_refresh_rotates_token_and_blacklists_old_one(user):
    client = csrf_client()
    login(client)
    old_cookie = client.cookies[settings.REFRESH_COOKIE_NAME].value

    r = client.post("/api/auth/refresh/", **with_csrf(client))
    assert r.status_code == 200
    assert r.data["access"]
    new_cookie = client.cookies[settings.REFRESH_COOKIE_NAME].value
    assert new_cookie != old_cookie

    # Replaying the OLD refresh token must fail (it was blacklisted by rotation).
    replay = csrf_client()
    replay.cookies[settings.REFRESH_COOKIE_NAME] = old_cookie
    r = replay.post("/api/auth/refresh/", **with_csrf(replay))
    assert r.status_code == 401


def test_refresh_for_deactivated_user_fails(user):
    client = csrf_client()
    login(client)
    user.is_active = False
    user.save()
    r = client.post("/api/auth/refresh/", **with_csrf(client))
    assert r.status_code == 401


def test_logout_blacklists_token_and_clears_cookie(user):
    client = csrf_client()
    login(client)
    token = client.cookies[settings.REFRESH_COOKIE_NAME].value

    r = client.post("/api/auth/logout/", **with_csrf(client))
    assert r.status_code == 204
    assert r.cookies[settings.REFRESH_COOKIE_NAME].value == ""

    stolen = csrf_client()
    stolen.cookies[settings.REFRESH_COOKIE_NAME] = token
    assert stolen.post("/api/auth/refresh/", **with_csrf(stolen)).status_code == 401


def test_logout_requires_csrf_token(user):
    client = csrf_client()
    login(client)
    assert client.post("/api/auth/logout/").status_code == 403


def test_logout_without_cookie_still_succeeds():
    client = csrf_client()
    assert client.post("/api/auth/logout/", **with_csrf(client)).status_code == 204


def test_csrf_endpoint_sets_cookie():
    client = APIClient()
    r = client.get("/api/auth/csrf/")
    assert r.status_code == 204
    assert "csrftoken" in r.cookies
