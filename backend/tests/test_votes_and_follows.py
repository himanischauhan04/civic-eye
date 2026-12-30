"""Step 8: votes (evidence only) and follows."""

import pytest
from django.db import IntegrityError, transaction
from rest_framework.exceptions import PermissionDenied

from reports import community_services as community
from reports.models import Report, Status, Vote
from tests.conftest import auth, make_image
from tests.test_reports_api import make_report, post_report

pytestmark = pytest.mark.django_db


def vote_url(report):
    return f"/api/reports/{report.id}/vote/"


def put_vote(client, report, kind, *files):
    data = {"kind": kind}
    if files:
        data["images"] = list(files)
    return client.put(vote_url(report), data, format="multipart")


def counts(api, report, who=None):
    client = auth(api, who) if who else api
    return client.get(f"/api/reports/{report.id}/").data["vote_counts"]


@pytest.fixture
def report(user):
    return make_report(user)


# ======================= votes =======================


def test_a_citizen_can_vote_and_the_counts_update(api, report, other_user):
    r = put_vote(auth(api, other_user), report, "STILL_EXISTS")
    assert r.status_code == 200
    assert r.data["kind"] == "STILL_EXISTS" and r.data["user"]["display_name"] == "Ravi"
    assert counts(api, report) == {"STILL_EXISTS": 1, "ALREADY_FIXED": 0, "INCORRECT": 0}


def test_the_list_rows_carry_the_counts_too(api, report, other_user):
    put_vote(auth(api, other_user), report, "INCORRECT")
    api.force_authenticate(None)
    row = api.get("/api/reports/").data["results"][0]
    assert row["vote_counts"] == {"STILL_EXISTS": 0, "ALREADY_FIXED": 0, "INCORRECT": 1}
    assert row["comments_count"] == 0


def test_the_detail_shows_my_vote_only_to_me(api, report, other_user, moderator):
    put_vote(auth(api, other_user), report, "STILL_EXISTS")
    mine = auth(api, other_user).get(f"/api/reports/{report.id}/").data["community"]
    assert mine["my_vote"]["kind"] == "STILL_EXISTS"
    theirs = auth(api, moderator).get(f"/api/reports/{report.id}/").data["community"]
    assert theirs["my_vote"] is None
    api.force_authenticate(None)
    assert api.get(f"/api/reports/{report.id}/").data["community"]["my_vote"] is None


def test_voting_needs_a_login(api, report):
    assert put_vote(api, report, "STILL_EXISTS").status_code == 401
    assert api.delete(vote_url(report)).status_code == 401


def test_you_cannot_verify_your_own_report(api, report, user):
    r = put_vote(auth(api, user), report, "STILL_EXISTS")
    assert r.status_code == 403
    assert "your own report" in r.data["detail"]
    assert Vote.objects.count() == 0


def test_changing_your_mind_keeps_one_vote(api, report, other_user):
    client = auth(api, other_user)
    put_vote(client, report, "STILL_EXISTS")
    r = put_vote(client, report, "ALREADY_FIXED")
    assert r.status_code == 200
    assert Vote.objects.filter(report=report, user=other_user).count() == 1
    assert counts(api, report) == {"STILL_EXISTS": 0, "ALREADY_FIXED": 1, "INCORRECT": 0}


def test_the_database_itself_refuses_a_second_vote(report, other_user):
    Vote.objects.create(report=report, user=other_user, kind="STILL_EXISTS")
    with pytest.raises(IntegrityError), transaction.atomic():
        Vote.objects.create(report=report, user=other_user, kind="INCORRECT")


def test_the_database_itself_refuses_an_unknown_kind(report, other_user):
    with pytest.raises(IntegrityError), transaction.atomic():
        Vote.objects.create(report=report, user=other_user, kind="MAYBE")


def test_an_unknown_kind_is_a_400(api, report, other_user):
    r = put_vote(auth(api, other_user), report, "MAYBE")
    assert r.status_code == 400 and "kind" in r.data


def test_a_missing_kind_is_a_400(api, report, other_user):
    r = auth(api, other_user).put(vote_url(report), {}, format="json")
    assert r.status_code == 400 and "kind" in r.data


def test_votes_never_change_the_status(api, report, other_user, moderator):
    for who in (other_user, moderator):
        put_vote(auth(api, who), report, "ALREADY_FIXED")
    report.refresh_from_db()
    assert report.status == Status.PENDING


@pytest.mark.parametrize("status", [Status.PENDING, Status.UNDER_REVIEW, Status.IN_PROGRESS, Status.RESOLVED])
def test_votes_are_open_on_every_status_except_rejected(api, user, other_user, status):
    report = make_report(user, status=status)
    assert put_vote(auth(api, other_user), report, "STILL_EXISTS").status_code == 200


def test_a_rejected_report_is_closed_to_votes(api, user, moderator):
    report = make_report(user, status=Status.REJECTED)
    r = put_vote(auth(api, moderator), report, "STILL_EXISTS")  # a moderator can SEE it, but it is closed
    assert r.status_code == 403 and "rejected" in r.data["detail"]


def test_a_report_you_cannot_see_is_a_404(api, user, other_user):
    report = make_report(user, status=Status.REJECTED)
    assert put_vote(auth(api, other_user), report, "STILL_EXISTS").status_code == 404
    assert put_vote(auth(api, other_user), Report(id=999999), "STILL_EXISTS").status_code == 404


def test_a_moderator_can_vote_on_someone_elses_report(api, report, moderator):
    assert put_vote(auth(api, moderator), report, "STILL_EXISTS").status_code == 200


def test_withdrawing_removes_the_vote_and_can_be_repeated(api, report, other_user):
    client = auth(api, other_user)
    put_vote(client, report, "STILL_EXISTS")
    assert client.delete(vote_url(report)).status_code == 204
    assert counts(api, report)["STILL_EXISTS"] == 0
    assert client.delete(vote_url(report)).status_code == 204  # nothing left to remove: still fine


def test_a_vote_is_refused_if_the_report_was_rejected_a_moment_ago(report, other_user):
    """The service re-reads the report under a lock, so a stale copy (still PENDING) cannot sneak a vote in."""
    stale = Report.objects.get(pk=report.pk)
    Report.objects.filter(pk=report.pk).update(status=Status.REJECTED)
    assert stale.status == Status.PENDING
    with pytest.raises(PermissionDenied):
        community.set_vote(stale, other_user, "STILL_EXISTS")
    assert Vote.objects.count() == 0


def test_a_comment_is_refused_if_the_report_was_rejected_a_moment_ago(report, other_user):
    stale = Report.objects.get(pk=report.pk)
    Report.objects.filter(pk=report.pk).update(status=Status.REJECTED)
    with pytest.raises(PermissionDenied):
        community.add_comment(stale, other_user, "hello")


def test_the_moderation_queue_shows_the_counts(api, report, other_user, moderator):
    put_vote(auth(api, other_user), report, "STILL_EXISTS")
    row = auth(api, moderator).get("/api/moderation/reports/").data["results"][0]
    assert row["vote_counts"]["STILL_EXISTS"] == 1


def test_community_flags_in_the_detail(api, user, other_user, moderator):
    mine = make_report(user)
    rejected = make_report(user, status=Status.REJECTED)

    def flags(who, report):
        client = auth(api, who) if who else api
        return {
            k: v for k, v in client.get(f"/api/reports/{report.id}/").data["community"].items() if k.startswith("can_")
        }

    assert flags(user, mine) == {"can_vote": False, "can_comment": True, "can_follow": True}
    assert flags(other_user, mine) == {"can_vote": True, "can_comment": True, "can_follow": True}
    api.force_authenticate(None)
    assert flags(None, mine) == {"can_vote": False, "can_comment": False, "can_follow": False}
    assert flags(moderator, rejected) == {"can_vote": False, "can_comment": False, "can_follow": True}


def test_the_list_does_not_ask_the_database_once_per_row(api, user, other_user, django_assert_max_num_queries):
    for i in range(12):
        r = make_report(user, title=f"r{i}")
        Vote.objects.create(report=r, user=other_user, kind="STILL_EXISTS")
    with django_assert_max_num_queries(6):
        assert api.get("/api/reports/").status_code == 200


# ======================= follows =======================


def follow_url(report):
    return f"/api/reports/{report.id}/follow/"


def test_follow_and_unfollow(api, report, other_user):
    client = auth(api, other_user)
    r = client.put(follow_url(report))
    assert r.status_code == 200 and r.data == {"is_following": True, "followers_count": 1}
    assert client.put(follow_url(report)).data == {"is_following": True, "followers_count": 1}  # repeat: no duplicate
    assert client.get(f"/api/reports/{report.id}/").data["community"]["is_following"] is True
    assert client.delete(follow_url(report)).data == {"is_following": False, "followers_count": 0}
    assert client.delete(follow_url(report)).status_code == 200  # repeat is fine


def test_following_needs_a_login_and_a_visible_report(api, report, user, other_user):
    assert api.put(follow_url(report)).status_code == 401
    hidden = make_report(user, status=Status.REJECTED)
    assert auth(api, other_user).put(follow_url(hidden)).status_code == 404


def test_you_follow_your_own_report_from_the_start(api, user):
    client = auth(api, user)
    created = post_report(client, images=[make_image()])
    assert created.status_code == 201
    community_info = created.data["community"]
    assert community_info["is_following"] is True and community_info["followers_count"] == 1


def test_commenting_follows_the_report(api, report, other_user):
    auth(api, other_user).post(f"/api/reports/{report.id}/comments/", {"body": "Same here"}, format="json")
    assert auth(api, other_user).get(f"/api/reports/{report.id}/").data["community"]["is_following"] is True


def test_the_following_filter_lists_only_followed_reports(api, user, other_user):
    followed, other = make_report(user, title="followed"), make_report(user, title="other")
    client = auth(api, other_user)
    client.put(follow_url(followed))
    titles = [r["title"] for r in client.get("/api/reports/?following=true").data["results"]]
    assert titles == ["followed"]
    assert len(client.get("/api/reports/").data["results"]) == 2
    assert other.id


def test_the_following_filter_needs_a_login(api, report):
    assert api.get("/api/reports/?following=true").status_code == 401


def test_follows_count_does_not_leak_who(api, report, other_user):
    auth(api, other_user).put(follow_url(report))
    body = api.get(f"/api/reports/{report.id}/").data
    assert body["community"]["followers_count"] == 1
    assert "Ravi" not in str(body["community"])
