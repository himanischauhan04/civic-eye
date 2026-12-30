"""Step 8: comments, hiding, and the rate limit."""

import pytest
from django.core.cache import cache

from reports.models import Comment, Status
from tests.conftest import auth
from tests.test_reports_api import make_report

pytestmark = pytest.mark.django_db


def comments_url(report):
    return f"/api/reports/{report.id}/comments/"


def say(client, report, body="Still broken this morning."):
    return client.post(comments_url(report), {"body": body}, format="json")


@pytest.fixture
def report(user):
    return make_report(user)


def test_a_citizen_comments_and_everyone_can_read(api, report, other_user):
    r = say(auth(api, other_user), report, "  Same problem here.  ")
    assert r.status_code == 201
    assert r.data["body"] == "Same problem here."  # trimmed
    assert r.data["author"] == {"id": other_user.id, "display_name": "Ravi"}
    assert r.data["permissions"] == {"can_delete": True, "can_hide": False, "can_unhide": False}
    api.force_authenticate(None)
    listing = api.get(comments_url(report))
    assert listing.status_code == 200 and listing.data["count"] == 1
    assert listing.data["results"][0]["permissions"]["can_delete"] is False
    assert "email" not in str(listing.data)


def test_comments_are_listed_oldest_first_and_counted(api, report, user, other_user):
    say(auth(api, other_user), report, "first")
    say(auth(api, user), report, "second")
    bodies = [c["body"] for c in api.get(comments_url(report)).data["results"]]
    assert bodies == ["first", "second"]
    assert api.get(f"/api/reports/{report.id}/").data["comments_count"] == 2


def test_commenting_needs_a_login(api, report):
    assert say(api, report).status_code == 401


@pytest.mark.parametrize("body", ["", "   ", "x" * 1001])
def test_bad_bodies_are_refused(api, report, other_user, body):
    r = say(auth(api, other_user), report, body)
    assert r.status_code == 400 and "body" in r.data
    assert Comment.objects.count() == 0


def test_a_body_of_exactly_1000_characters_is_fine(api, report, other_user):
    assert say(auth(api, other_user), report, "x" * 1000).status_code == 201


def test_the_owner_can_comment_on_their_own_report(api, report, user):
    assert say(auth(api, user), report).status_code == 201


def test_a_rejected_report_is_closed_to_comments(api, user, moderator):
    rejected = make_report(user, status=Status.REJECTED)
    r = say(auth(api, moderator), rejected)
    assert r.status_code == 403 and "rejected" in r.data["detail"]


def test_comments_of_a_report_you_cannot_see_are_a_404(api, user, other_user):
    rejected = make_report(user, status=Status.REJECTED)
    assert auth(api, other_user).get(comments_url(rejected)).status_code == 404
    assert say(auth(api, other_user), rejected).status_code == 404
    assert auth(api, user).get(comments_url(rejected)).status_code == 200  # the owner can read the thread


def test_old_comments_stay_readable_after_a_report_is_rejected(api, user, other_user, moderator):
    report = make_report(user)
    say(auth(api, other_user), report, "before")
    report.status = Status.REJECTED
    report.save()
    assert auth(api, moderator).get(comments_url(report)).data["count"] == 1


# ======================= delete =======================


def test_the_author_deletes_their_own_comment(api, report, other_user):
    comment_id = say(auth(api, other_user), report).data["id"]
    assert auth(api, other_user).delete(f"/api/comments/{comment_id}/").status_code == 204
    assert Comment.objects.count() == 0


def test_nobody_else_deletes_it_not_even_a_moderator(api, report, user, other_user, moderator):
    comment_id = say(auth(api, other_user), report).data["id"]
    for who in (user, moderator):
        r = auth(api, who).delete(f"/api/comments/{comment_id}/")
        assert r.status_code == 403
    api.force_authenticate(None)
    assert api.delete(f"/api/comments/{comment_id}/").status_code == 401
    assert Comment.objects.count() == 1


def test_deleting_a_missing_comment_is_a_404(api, other_user):
    assert auth(api, other_user).delete("/api/comments/999999/").status_code == 404


def test_a_comment_on_a_report_you_cannot_see_does_not_exist_for_you(api, user, other_user):
    rejected = make_report(user, status=Status.REJECTED)
    comment = Comment.objects.create(report=rejected, author=user, body="mine")
    assert auth(api, other_user).delete(f"/api/comments/{comment.id}/").status_code == 404


# ======================= hide =======================


def hide(client, comment_id):
    return client.post(f"/api/comments/{comment_id}/hide/")


def unhide(client, comment_id):
    return client.post(f"/api/comments/{comment_id}/unhide/")


def test_a_moderator_hides_and_the_public_sees_a_placeholder(api, report, other_user, moderator):
    comment_id = say(auth(api, other_user), report, "rude words").data["id"]
    r = hide(auth(api, moderator), comment_id)
    assert r.status_code == 200
    assert r.data["is_hidden"] is True and r.data["body"] == "rude words"  # staff still see the text
    assert r.data["hidden_by"] == {"id": moderator.id, "display_name": "Mod"}
    assert r.data["permissions"] == {"can_delete": False, "can_hide": False, "can_unhide": True}

    api.force_authenticate(None)
    public = api.get(comments_url(report)).data["results"][0]
    assert public["is_hidden"] is True and public["body"] == "" and public["images"] == []
    assert public["hidden_by"] is None and public["hidden_at"] is None  # who hid it is for staff only
    assert "rude" not in str(public)
    author_view = auth(api, other_user).get(comments_url(report)).data["results"][0]
    assert author_view["body"] == ""


def test_hidden_comments_are_not_counted_publicly(api, report, other_user, moderator):
    comment_id = say(auth(api, other_user), report).data["id"]
    hide(auth(api, moderator), comment_id)
    assert api.get(f"/api/reports/{report.id}/").data["comments_count"] == 0


def test_unhide_restores_the_comment(api, report, other_user, moderator):
    comment_id = say(auth(api, other_user), report, "fine really").data["id"]
    hide(auth(api, moderator), comment_id)
    r = unhide(auth(api, moderator), comment_id)
    assert r.data["is_hidden"] is False and r.data["hidden_by"] is None
    api.force_authenticate(None)
    assert api.get(comments_url(report)).data["results"][0]["body"] == "fine really"


def test_hiding_twice_changes_nothing(api, report, other_user, moderator):
    comment_id = say(auth(api, other_user), report).data["id"]
    first = hide(auth(api, moderator), comment_id).data["hidden_at"]
    assert hide(auth(api, moderator), comment_id).data["hidden_at"] == first


def test_only_staff_can_hide(api, report, user, other_user):
    comment_id = say(auth(api, other_user), report).data["id"]
    for who in (user, other_user):
        assert hide(auth(api, who), comment_id).status_code == 403
    api.force_authenticate(None)
    assert hide(api, comment_id).status_code == 401
    assert unhide(auth(api, user), comment_id).status_code == 403
    assert Comment.objects.get(pk=comment_id).is_hidden is False


def test_an_author_can_still_delete_a_hidden_comment(api, report, other_user, moderator):
    comment_id = say(auth(api, other_user), report).data["id"]
    hide(auth(api, moderator), comment_id)
    assert auth(api, other_user).delete(f"/api/comments/{comment_id}/").status_code == 204


def test_hiding_a_missing_comment_is_a_404(api, moderator):
    assert hide(auth(api, moderator), 999999).status_code == 404


# ======================= rate limit =======================


def test_the_31st_comment_in_an_hour_is_refused(api, report, other_user):
    client = auth(api, other_user)
    codes = [say(client, report, f"c{i}").status_code for i in range(31)]
    assert codes[:30] == [201] * 30 and codes[30] == 429
    assert client.get(comments_url(report)).status_code == 200  # reading is never limited by this


def test_the_comment_limit_is_per_person(api, report, user, other_user):
    for i in range(30):
        say(auth(api, other_user), report, f"c{i}")
    assert say(auth(api, other_user), report).status_code == 429
    assert say(auth(api, user), report).status_code == 201


def test_the_vote_limit_is_per_person_and_only_counts_writes(api, report, other_user):
    cache.clear()
    client = auth(api, other_user)
    codes = [
        client.put(f"/api/reports/{report.id}/vote/", {"kind": "STILL_EXISTS"}, format="json").status_code
        for _ in range(61)
    ]
    assert codes[:60] == [200] * 60 and codes[60] == 429
