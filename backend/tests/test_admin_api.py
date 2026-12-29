"""Step 6: the admin dashboard numbers and role management."""

from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone

from reports.models import Category, Report, Status
from tests.conftest import auth
from tests.test_reports_api import make_report

pytestmark = pytest.mark.django_db
User = get_user_model()
STATS = "/api/admin/stats/"
USERS = "/api/admin/users/"


def api_with_token(token):
    """A fresh client that sends a real login token, so the user is loaded from the database like in production."""
    from rest_framework.test import APIClient

    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    return client


@pytest.fixture
def admin_user(db):
    return User.objects.create_user("admin@example.com", "Str0ng-pass-123", display_name="Admin", role="admin")


# ======================= stats =======================


def test_stats_are_admin_only(api, user, moderator, admin_user):
    assert api.get(STATS).status_code == 401
    assert auth(api, user).get(STATS).status_code == 403
    assert auth(api, moderator).get(STATS).status_code == 403  # moderators have the queue, not the dashboard
    assert auth(api, admin_user).get(STATS).status_code == 200


def test_stats_when_there_is_nothing_yet(api, admin_user):
    r = auth(api, admin_user).get(STATS)
    assert r.data["total"] == 0
    assert r.data["by_status"] == dict.fromkeys(Status.values, 0)
    assert r.data["average_resolution_hours"] is None and r.data["resolved_count"] == 0
    assert len(r.data["by_category"]) == Category.objects.count() == 7  # every category, even with 0
    assert all(c["count"] == 0 for c in r.data["by_category"])
    assert r.data["users"] == {"total": 1, "citizen": 0, "moderator": 0, "admin": 1}


def test_stats_count_by_status_and_category(api, user, admin_user):
    make_report(user, category="pothole")
    make_report(user, category="pothole", status=Status.RESOLVED)
    make_report(user, category="garbage", status=Status.IN_PROGRESS)
    r = auth(api, admin_user).get(STATS)
    assert r.data["total"] == 3
    assert r.data["by_status"]["PENDING"] == 1 and r.data["by_status"]["RESOLVED"] == 1
    counts = {c["slug"]: c["count"] for c in r.data["by_category"]}
    assert counts["pothole"] == 2 and counts["garbage"] == 1 and counts["other"] == 0


def test_per_day_has_one_entry_per_day_including_empty_days(api, user, admin_user):
    old = make_report(user)
    make_report(user)
    Report.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=5))
    r = auth(api, admin_user).get(STATS)
    days = r.data["per_day"]
    assert len(days) == 30 and r.data["days"] == 30
    today = timezone.localdate()
    assert days[-1] == {"date": today.isoformat(), "count": 1}
    assert days[-6] == {"date": (today - timedelta(days=5)).isoformat(), "count": 1}
    assert sum(d["count"] for d in days) == 2
    assert [d["date"] for d in days] == sorted(d["date"] for d in days)  # oldest first


def test_reports_older_than_the_window_are_not_in_the_chart(api, user, admin_user):
    old = make_report(user)
    Report.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=40))
    r = auth(api, admin_user).get(STATS)
    assert sum(d["count"] for d in r.data["per_day"]) == 0
    assert r.data["total"] == 1  # but it still counts in the totals


@pytest.mark.parametrize("asked,expected", [("7", 7), ("0", 1), ("-3", 1), ("1000", 90), ("abc", 30), ("", 30)])
def test_days_is_clamped(api, admin_user, asked, expected):
    r = auth(api, admin_user).get(STATS + f"?days={asked}")
    assert r.status_code == 200 and r.data["days"] == expected and len(r.data["per_day"]) == expected


def test_average_resolution_time_in_hours(api, user, admin_user):
    now = timezone.now()
    quick = make_report(user, status=Status.RESOLVED, resolved_at=now)
    slow = make_report(user, status=Status.RESOLVED, resolved_at=now)
    Report.objects.filter(pk=quick.pk).update(created_at=now - timedelta(hours=10))
    Report.objects.filter(pk=slow.pk).update(created_at=now - timedelta(hours=20))
    make_report(user, status=Status.PENDING)  # open reports do not count
    r = auth(api, admin_user).get(STATS)
    assert r.data["resolved_count"] == 2 and r.data["average_resolution_hours"] == 15.0


def test_stats_count_users_by_role(api, user, other_user, moderator, admin_user):
    r = auth(api, admin_user).get(STATS)
    assert r.data["users"] == {"total": 4, "citizen": 2, "moderator": 1, "admin": 1}


def test_stats_use_a_fixed_number_of_queries(api, user, admin_user, django_assert_max_num_queries):
    for i in range(6):
        make_report(user, title=f"R{i}")
    with django_assert_max_num_queries(10):
        assert auth(api, admin_user).get(STATS).status_code == 200


# ======================= users =======================


def test_user_management_is_admin_only(api, user, moderator, admin_user):
    assert api.get(USERS).status_code == 401
    assert auth(api, user).get(USERS).status_code == 403
    assert auth(api, moderator).get(USERS).status_code == 403
    assert auth(api, admin_user).get(USERS).status_code == 200
    assert auth(api, moderator).patch(f"{USERS}{user.id}/", {"role": "admin"}, format="json").status_code == 403


def test_the_list_shows_roles_and_report_counts_but_never_passwords(api, user, admin_user):
    make_report(user)
    make_report(user)
    r = auth(api, admin_user).get(USERS)
    row = next(u for u in r.data["results"] if u["email"] == user.email)
    assert row["role"] == "citizen" and row["reports_count"] == 2
    assert set(row) == {"id", "email", "display_name", "role", "is_active", "date_joined", "reports_count"}


def test_the_list_searches_and_filters(api, user, other_user, moderator, admin_user):
    client = auth(api, admin_user)
    assert [u["email"] for u in client.get(USERS + "?search=asha").data["results"]] == [user.email]
    assert [u["email"] for u in client.get(USERS + "?role=moderator").data["results"]] == [moderator.email]
    assert client.get(USERS + "?role=wizard").status_code == 400


def test_a_promotion_works_at_once_even_for_a_token_issued_before_it(api, user, admin_user):
    """The role is read from the database on every request, so a token made BEFORE the promotion gets the new role."""
    from rest_framework_simplejwt.tokens import AccessToken

    reporter = User.objects.create_user("x@example.com", "Str0ng-pass-123", display_name="X")
    report = make_report(reporter)
    old_token = str(AccessToken.for_user(user))
    as_citizen = api_with_token(old_token)
    body = {"status": "UNDER_REVIEW"}
    assert as_citizen.post(f"/api/reports/{report.id}/status/", body, format="json").status_code == 403

    r = auth(api, admin_user).patch(f"{USERS}{user.id}/", {"role": "moderator"}, format="json")
    assert r.status_code == 200 and r.data["role"] == "moderator"

    assert as_citizen.post(f"/api/reports/{report.id}/status/", body, format="json").status_code == 200  # same token


def test_a_demotion_also_works_at_once(api, user, admin_user):
    from rest_framework_simplejwt.tokens import AccessToken

    user.role = "moderator"
    user.save()
    token = str(AccessToken.for_user(user))
    assert api_with_token(token).get("/api/moderation/summary/").status_code == 200
    auth(api, admin_user).patch(f"{USERS}{user.id}/", {"role": "citizen"}, format="json")
    assert api_with_token(token).get("/api/moderation/summary/").status_code == 403


def test_an_admin_can_demote_another_admin(api, admin_user):
    second = User.objects.create_user("second@example.com", "Str0ng-pass-123", display_name="Second", role="admin")
    r = auth(api, admin_user).patch(f"{USERS}{second.id}/", {"role": "citizen"}, format="json")
    assert r.status_code == 200
    second.refresh_from_db()
    assert second.role == "citizen"


def test_nobody_can_change_their_own_role(api, admin_user):
    r = auth(api, admin_user).patch(f"{USERS}{admin_user.id}/", {"role": "citizen"}, format="json")
    assert r.status_code == 403 and "your own role" in r.data["detail"]
    admin_user.refresh_from_db()
    assert admin_user.role == "admin"  # so there is always at least one admin left


def test_only_known_roles_are_accepted(api, user, admin_user):
    for bad in ["wizard", "", "ADMIN "]:
        assert auth(api, admin_user).patch(f"{USERS}{user.id}/", {"role": bad}, format="json").status_code == 400


def test_nothing_but_the_role_can_be_changed_here(api, user, admin_user):
    r = auth(api, admin_user).patch(
        f"{USERS}{user.id}/",
        {
            "role": "moderator",
            "email": "hacked@example.com",
            "display_name": "Hacked",
            "is_active": False,
            "is_staff": True,
        },
        format="json",
    )
    assert r.status_code == 200
    user.refresh_from_db()
    assert (user.role, user.email, user.display_name, user.is_active, user.is_staff) == (
        "moderator", "asha@example.com", "Asha", True, False,
    )  # fmt: skip


def test_put_post_and_delete_are_not_allowed(api, user, admin_user):
    client = auth(api, admin_user)
    assert client.put(f"{USERS}{user.id}/", {"role": "admin"}, format="json").status_code == 405
    assert client.post(USERS, {"email": "n@example.com"}, format="json").status_code == 405
    assert client.delete(f"{USERS}{user.id}/").status_code == 405
    assert User.objects.filter(pk=user.pk).exists()


def test_unknown_user_is_404(api, admin_user):
    assert auth(api, admin_user).patch(f"{USERS}999999/", {"role": "moderator"}, format="json").status_code == 404
