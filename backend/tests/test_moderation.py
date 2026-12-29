"""Step 6: changing a report's status (the workflow), the moderation queue and its summary."""

from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from rest_framework.exceptions import ValidationError as DRFValidationError

from reports import services, workflow
from reports.models import Report, Status, StatusHistory
from tests.conftest import auth
from tests.test_reports_api import make_report

pytestmark = pytest.mark.django_db


@pytest.fixture
def admin_user(db):
    return get_user_model().objects.create_user(
        "admin@example.com", "Str0ng-pass-123", display_name="Admin", role="admin"
    )


def status_url(report):
    return f"/api/reports/{report.id}/status/"


def move(api, who, report, new, note=""):
    return auth(api, who).post(status_url(report), {"status": new, "note": note}, format="json")


# ======================= the workflow as data =======================


def test_the_workflow_table(user, moderator, admin_user):
    for open_status, step in workflow.FORWARD.items():
        assert workflow.allowed_next(open_status, moderator) == [step, Status.REJECTED]
        assert workflow.allowed_next(open_status, admin_user) == [step, Status.REJECTED]
        assert workflow.allowed_next(open_status, user) == []
    for finished in workflow.FINISHED:
        assert workflow.allowed_next(finished, moderator) == []  # only an admin can reopen
        assert workflow.allowed_next(finished, admin_user) == [Status.UNDER_REVIEW]
        assert workflow.allowed_next(finished, user) == []


def test_every_status_is_either_open_or_finished():
    assert set(workflow.FORWARD) | set(workflow.FINISHED) == set(Status.values)


# ======================= moving along =======================


def test_a_moderator_walks_a_report_all_the_way_to_resolved(api, user, moderator):
    report = make_report(user)
    chain = [Status.UNDER_REVIEW, Status.ACKNOWLEDGED, Status.IN_PROGRESS, Status.RESOLVED]
    for new in chain:
        r = move(api, moderator, report, new, "  Crew assigned.  ")
        assert r.status_code == 200 and r.data["status"] == new
    report.refresh_from_db()
    assert report.status == Status.RESOLVED and report.resolved_at is not None
    rows = list(report.history.order_by("id").values_list("old_status", "new_status", "note"))
    assert rows == [
        ("", "PENDING", ""),
        ("PENDING", "UNDER_REVIEW", "Crew assigned."),  # the note is trimmed
        ("UNDER_REVIEW", "ACKNOWLEDGED", "Crew assigned."),
        ("ACKNOWLEDGED", "IN_PROGRESS", "Crew assigned."),
        ("IN_PROGRESS", "RESOLVED", "Crew assigned."),
    ]


def test_the_history_records_who_did_it_without_leaking_their_email(api, user, moderator):
    report = make_report(user)
    r = move(api, moderator, report, Status.UNDER_REVIEW)
    entry = r.data["history"][-1]
    assert entry["changed_by"]["display_name"] == "Mod"
    assert "email" not in entry["changed_by"]
    assert StatusHistory.objects.filter(report=report).latest("id").changed_by == moderator


def test_a_status_change_updates_updated_at_but_resolved_at_only_when_resolved(api, user, moderator):
    report = make_report(user)
    before = Report.objects.get(pk=report.pk).updated_at
    move(api, moderator, report, Status.UNDER_REVIEW)
    report.refresh_from_db()
    assert report.updated_at > before and report.resolved_at is None


@pytest.mark.parametrize(
    "start,wanted",
    [
        (Status.PENDING, Status.RESOLVED),  # skipping ahead
        (Status.PENDING, Status.IN_PROGRESS),
        (Status.PENDING, Status.PENDING),  # not a move
        (Status.UNDER_REVIEW, Status.PENDING),  # backwards
        (Status.IN_PROGRESS, Status.ACKNOWLEDGED),
    ],
)
def test_only_one_step_forward_or_reject(api, user, moderator, start, wanted):
    report = make_report(user, status=start)
    r = move(api, moderator, report, wanted, "note")
    assert r.status_code == 400 and "cannot move to" in r.data["status"][0]
    assert "Allowed:" in r.data["status"][0]
    report.refresh_from_db()
    assert report.status == start and report.history.count() == 1  # nothing changed, nothing recorded


# ======================= rejecting and reopening need a reason =======================


@pytest.mark.parametrize("start", [Status.PENDING, Status.UNDER_REVIEW, Status.ACKNOWLEDGED, Status.IN_PROGRESS])
def test_reject_from_any_open_status_needs_a_note(api, user, moderator, start):
    report = make_report(user, status=start)
    for bad in ["", "   "]:
        r = move(api, moderator, report, Status.REJECTED, bad)
        assert r.status_code == 400 and "Say why" in r.data["note"][0]
    assert api.post(status_url(report), {"status": "REJECTED"}, format="json").status_code == 400  # note missing
    ok = move(api, moderator, report, Status.REJECTED, "Duplicate of another report.")
    assert ok.status_code == 200 and ok.data["status"] == Status.REJECTED


def test_a_resolved_report_cannot_be_rejected(api, user, moderator, admin_user):
    report = make_report(user, status=Status.RESOLVED)
    assert move(api, admin_user, report, Status.REJECTED, "x").status_code == 400


def test_a_rejected_report_is_hidden_from_the_public_but_not_from_its_owner(api, user, other_user, moderator):
    report = make_report(user)
    move(api, moderator, report, Status.REJECTED, "Not a civic issue.")
    url = f"/api/reports/{report.id}/"
    api.force_authenticate(None)
    assert api.get(url).status_code == 404
    assert auth(api, other_user).get(url).status_code == 404
    assert auth(api, user).get(url).status_code == 200
    api.force_authenticate(None)
    assert report.id not in [r["id"] for r in api.get("/api/reports/").data["results"]]


def test_the_owner_sees_the_reason_in_the_history(api, user, moderator):
    report = make_report(user)
    move(api, moderator, report, Status.REJECTED, "Not a civic issue.")
    history = auth(api, user).get(f"/api/reports/{report.id}/").data["history"]
    assert history[-1]["new_status"] == "REJECTED" and history[-1]["note"] == "Not a civic issue."


# ======================= reopening: admin only =======================


@pytest.mark.parametrize("finished", [Status.RESOLVED, Status.REJECTED])
def test_a_moderator_cannot_reopen(api, user, moderator, finished):
    report = make_report(user, status=finished)
    r = move(api, moderator, report, Status.UNDER_REVIEW, "Please look again.")
    assert r.status_code == 403 and "Only an admin can reopen" in r.data["detail"]
    report.refresh_from_db()
    assert report.status == finished


@pytest.mark.parametrize("finished", [Status.RESOLVED, Status.REJECTED])
def test_an_admin_can_reopen_with_a_reason(api, user, admin_user, finished):
    report = make_report(user, status=finished, resolved_at=timezone.now() if finished == Status.RESOLVED else None)
    assert move(api, admin_user, report, Status.UNDER_REVIEW, "").status_code == 400  # reason needed
    r = move(api, admin_user, report, Status.UNDER_REVIEW, "The fix did not hold.")
    assert r.status_code == 200 and r.data["status"] == Status.UNDER_REVIEW
    report.refresh_from_db()
    assert report.resolved_at is None  # no longer "resolved"
    assert report.history.latest("id").note == "The fix did not hold."


def test_an_admin_cannot_reopen_straight_to_another_status(api, user, admin_user):
    report = make_report(user, status=Status.RESOLVED)
    assert move(api, admin_user, report, Status.PENDING, "x").status_code == 400


def test_a_resolved_report_can_go_round_again(api, user, moderator, admin_user):
    report = make_report(user)
    for new in [Status.UNDER_REVIEW, Status.ACKNOWLEDGED, Status.IN_PROGRESS, Status.RESOLVED]:
        move(api, moderator, report, new)
    move(api, admin_user, report, Status.UNDER_REVIEW, "Came back.")
    for new in [Status.ACKNOWLEDGED, Status.IN_PROGRESS, Status.RESOLVED]:
        assert move(api, moderator, report, new).status_code == 200
    report.refresh_from_db()
    assert report.resolved_at is not None


# ======================= who may call it =======================


def test_citizens_and_anonymous_cannot_change_status(api, user, other_user):
    report = make_report(user)
    assert api.post(status_url(report), {"status": "UNDER_REVIEW"}, format="json").status_code == 401
    assert move(api, user, report, Status.UNDER_REVIEW).status_code == 403  # not even the owner
    assert move(api, other_user, report, Status.UNDER_REVIEW).status_code == 403
    report.refresh_from_db()
    assert report.status == Status.PENDING


def test_someone_who_cannot_see_the_report_gets_404_not_403(api, user, other_user):
    report = make_report(user, status=Status.REJECTED)
    assert move(api, other_user, report, Status.UNDER_REVIEW).status_code == 404


@pytest.mark.parametrize(
    "body", [{}, {"status": "NOPE"}, {"status": ""}, {"status": "UNDER_REVIEW", "note": "x" * 501}]
)
def test_bad_requests_are_400(api, user, moderator, body):
    report = make_report(user)
    assert auth(api, moderator).post(status_url(report), body, format="json").status_code == 400


def test_unknown_report_is_404(api, moderator):
    assert (
        auth(api, moderator).post("/api/reports/999999/status/", {"status": "UNDER_REVIEW"}, format="json").status_code
        == 404
    )


def test_patch_still_cannot_set_the_status(api, user, moderator):
    report = make_report(user)
    for who in (user, moderator):
        r = auth(api, who).patch(f"/api/reports/{report.id}/", {"status": "RESOLVED"}, format="json")
        assert r.status_code in (400, 403)
    report.refresh_from_db()
    assert report.status == Status.PENDING


# ======================= what the report says about permissions =======================


def test_permissions_in_the_detail_follow_the_workflow(api, user, other_user, moderator, admin_user):
    pending = make_report(user)
    resolved = make_report(user, status=Status.RESOLVED)

    def perms(who, report):
        return auth(api, who).get(f"/api/reports/{report.id}/").data["permissions"]

    assert perms(moderator, pending)["allowed_next_statuses"] == ["UNDER_REVIEW", "REJECTED"]
    assert perms(moderator, pending)["can_change_status"] is True
    assert perms(moderator, resolved) == {
        "can_edit": False, "can_delete": False, "can_change_status": False, "allowed_next_statuses": [],
    }  # fmt: skip
    assert perms(admin_user, resolved)["allowed_next_statuses"] == ["UNDER_REVIEW"]
    assert perms(user, pending)["allowed_next_statuses"] == []
    assert perms(other_user, pending)["can_change_status"] is False


def test_once_a_report_moves_on_the_owner_can_no_longer_change_it(api, user, moderator):
    from tests.conftest import make_image

    report = make_report(user)
    move(api, moderator, report, Status.UNDER_REVIEW)
    client = auth(api, user)
    assert client.patch(f"/api/reports/{report.id}/", {"title": "New"}, format="json").status_code == 403
    assert client.delete(f"/api/reports/{report.id}/").status_code == 403
    assert (
        client.post(f"/api/reports/{report.id}/images/", {"images": [make_image()]}, format="multipart").status_code
        == 403
    )


# ======================= two moderators at once =======================


def test_the_service_judges_against_the_fresh_row_not_a_stale_copy(user, moderator):
    """Moderator A and B both opened a PENDING report. A moves it on. B, still holding the old copy, tries the same."""
    report = make_report(user)
    stale_for_b = Report.objects.get(pk=report.pk)
    services.change_status(report, moderator, Status.UNDER_REVIEW)
    with pytest.raises(DRFValidationError) as excinfo:
        services.change_status(stale_for_b, moderator, Status.UNDER_REVIEW)  # would be a no-op "move" now
    assert "cannot move to" in str(excinfo.value.detail)
    assert report.history.count() == 2  # created + A's move, and not B's


def test_the_service_refuses_a_citizen_even_if_a_view_forgets_to_check(user):
    report = make_report(user)
    with pytest.raises(PermissionDenied):
        services.change_status(report, user, Status.UNDER_REVIEW)


# ======================= the moderation queue =======================

QUEUE = "/api/moderation/reports/"


def test_only_staff_may_open_the_queue(api, user, moderator, admin_user):
    assert api.get(QUEUE).status_code == 401
    assert auth(api, user).get(QUEUE).status_code == 403
    assert auth(api, moderator).get(QUEUE).status_code == 200
    assert auth(api, admin_user).get(QUEUE).status_code == 200


def test_the_queue_shows_everything_including_rejected_oldest_first(api, user, moderator):
    old = make_report(user, title="Old")
    rejected = make_report(user, title="Rejected one", status=Status.REJECTED)
    new = make_report(user, title="New")
    Report.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=3))
    r = auth(api, moderator).get(QUEUE)
    assert [x["id"] for x in r.data["results"]] == [old.id, rejected.id, new.id]
    assert r.data["count"] == 3
    assert {"id", "title", "status", "category", "reporter", "created_at"} <= set(r.data["results"][0])


def test_the_queue_filters_searches_and_reorders(api, user, moderator):
    a = make_report(user, title="Deep pothole", category="pothole", status=Status.PENDING)
    b = make_report(user, title="Garbage heap", category="garbage", status=Status.IN_PROGRESS)
    client = auth(api, moderator)
    ids = lambda q: [x["id"] for x in client.get(QUEUE + q).data["results"]]  # noqa: E731
    assert ids("?status=PENDING") == [a.id]
    assert ids("?category=garbage") == [b.id]
    assert ids("?search=pothole") == [a.id]
    assert ids("?ordering=-created_at") == [b.id, a.id]
    assert client.get(QUEUE + "?status=NOPE").status_code == 400


def test_the_queue_does_not_run_a_query_per_report(api, user, moderator, django_assert_max_num_queries):
    for i in range(8):
        make_report(user, title=f"Report {i}")
    with django_assert_max_num_queries(6):
        assert auth(api, moderator).get(QUEUE).status_code == 200


# ======================= the summary =======================

SUMMARY = "/api/moderation/summary/"


def test_the_summary_is_staff_only(api, user, moderator):
    assert api.get(SUMMARY).status_code == 401
    assert auth(api, user).get(SUMMARY).status_code == 403
    assert auth(api, moderator).get(SUMMARY).status_code == 200


def test_the_summary_counts_every_status_even_with_zero(api, user, moderator):
    r = auth(api, moderator).get(SUMMARY)
    assert r.data == {"total": 0, "by_status": dict.fromkeys(Status.values, 0), "oldest_pending_at": None}


def test_the_summary_counts_and_finds_the_longest_waiting_pending_report(api, user, moderator):
    first = make_report(user)
    make_report(user)
    make_report(user, status=Status.RESOLVED)
    make_report(user, status=Status.REJECTED)
    stamp = timezone.now() - timedelta(days=2)
    Report.objects.filter(pk=first.pk).update(created_at=stamp)
    r = auth(api, moderator).get(SUMMARY)
    assert r.data["total"] == 4
    assert r.data["by_status"]["PENDING"] == 2 and r.data["by_status"]["RESOLVED"] == 1
    assert r.data["by_status"]["REJECTED"] == 1 and r.data["by_status"]["IN_PROGRESS"] == 0
    assert r.json()["oldest_pending_at"].startswith(stamp.strftime("%Y-%m-%dT%H:%M"))
