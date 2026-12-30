"""Step 8: proof photos on votes and comments (one ProofImage table, exactly one parent)."""

import pytest
from django.db import IntegrityError, transaction

from reports.models import Comment, ProofImage, Status, Vote
from tests.conftest import auth, make_image
from tests.test_comments import comments_url
from tests.test_reports_api import make_report
from tests.test_votes_and_follows import put_vote, vote_url

pytestmark = pytest.mark.django_db


@pytest.fixture
def report(user):
    return make_report(user)


def proof_files(settings):
    root = settings.MEDIA_ROOT / "proof"
    return sorted(p.name for p in root.rglob("*") if p.is_file()) if root.exists() else []


def comment_with(client, report, *files, body="See the photo"):
    return client.post(comments_url(report), {"body": body, "images": list(files)}, format="multipart")


# ======================= votes =======================


def test_a_vote_can_carry_photos(api, report, other_user, settings):
    r = put_vote(auth(api, other_user), report, "ALREADY_FIXED", make_image(), make_image())
    assert r.status_code == 200
    assert [i["position"] for i in r.data["images"]] == [0, 1]
    assert all("/proof/" in i["url"] for i in r.data["images"])
    assert len(proof_files(settings)) == 2


def test_stored_names_are_random_and_never_the_original(api, report, other_user, settings):
    put_vote(auth(api, other_user), report, "ALREADY_FIXED", make_image(name="my-home-address.jpg"))
    names = proof_files(settings)
    assert len(names) == 1 and "address" not in names[0]


def test_more_than_three_photos_is_a_400_and_nothing_is_saved(api, report, other_user, settings):
    r = put_vote(auth(api, other_user), report, "ALREADY_FIXED", *[make_image() for _ in range(4)])
    assert r.status_code == 400 and "images" in r.data
    assert Vote.objects.count() == 0 and proof_files(settings) == []


def test_a_fake_image_is_refused_and_no_vote_is_made(api, report, other_user):
    from django.core.files.uploadedfile import SimpleUploadedFile

    bad = SimpleUploadedFile("evil.jpg", b"<?php echo 1; ?>", content_type="image/jpeg")
    r = put_vote(auth(api, other_user), report, "ALREADY_FIXED", bad)
    assert r.status_code == 400 and "not a valid" in str(r.data)
    assert Vote.objects.count() == 0


def test_adding_photos_to_the_same_verdict_keeps_the_old_ones(api, report, other_user, settings):
    client = auth(api, other_user)
    put_vote(client, report, "ALREADY_FIXED", make_image(), make_image())
    r = put_vote(client, report, "ALREADY_FIXED", make_image())
    assert [i["position"] for i in r.data["images"]] == [0, 1, 2]
    assert len(proof_files(settings)) == 3


def test_the_fourth_photo_over_two_requests_is_refused_and_the_old_ones_stay(api, report, other_user, settings):
    client = auth(api, other_user)
    put_vote(client, report, "ALREADY_FIXED", make_image(), make_image())
    r = put_vote(client, report, "ALREADY_FIXED", make_image(), make_image())
    assert r.status_code == 400 and "can add 1 more" in str(r.data)
    assert Vote.objects.get().images.count() == 2 and len(proof_files(settings)) == 2


def test_a_different_verdict_drops_the_old_photos_and_their_files(
    api, report, other_user, settings, django_capture_on_commit_callbacks
):
    client = auth(api, other_user)
    put_vote(client, report, "ALREADY_FIXED", make_image(), make_image())
    with django_capture_on_commit_callbacks(execute=True):
        r = put_vote(client, report, "STILL_EXISTS", make_image())
    assert r.data["kind"] == "STILL_EXISTS" and len(r.data["images"]) == 1
    assert ProofImage.objects.count() == 1 and len(proof_files(settings)) == 1


def test_withdrawing_deletes_the_photos_files(api, report, other_user, settings, django_capture_on_commit_callbacks):
    client = auth(api, other_user)
    put_vote(client, report, "ALREADY_FIXED", make_image(), make_image())
    with django_capture_on_commit_callbacks(execute=True):
        assert client.delete(vote_url(report)).status_code == 204
    assert ProofImage.objects.count() == 0 and proof_files(settings) == []


def test_files_stay_until_the_database_change_commits(
    api, report, other_user, settings, django_capture_on_commit_callbacks
):
    client = auth(api, other_user)
    put_vote(client, report, "ALREADY_FIXED", make_image())
    with django_capture_on_commit_callbacks(execute=False):
        client.delete(vote_url(report))
        assert len(proof_files(settings)) == 1  # not yet: the delete has not committed


def test_evidence_lists_only_votes_with_photos(api, report, other_user, moderator):
    put_vote(auth(api, other_user), report, "ALREADY_FIXED", make_image())
    put_vote(auth(api, moderator), report, "STILL_EXISTS")  # no photo
    api.force_authenticate(None)
    r = api.get(f"/api/reports/{report.id}/evidence/")
    assert r.status_code == 200 and r.data["count"] == 1
    item = r.data["results"][0]
    assert item["kind"] == "ALREADY_FIXED" and item["user"]["display_name"] == "Ravi" and len(item["images"]) == 1
    assert "email" not in str(r.data)


def test_evidence_of_a_hidden_report_is_a_404(api, user, other_user):
    rejected = make_report(user, status=Status.REJECTED)
    assert auth(api, other_user).get(f"/api/reports/{rejected.id}/evidence/").status_code == 404


# ======================= comments =======================


def test_a_comment_can_carry_photos(api, report, other_user, settings):
    r = comment_with(auth(api, other_user), report, make_image(), make_image(), make_image())
    assert r.status_code == 201 and len(r.data["images"]) == 3
    assert len(proof_files(settings)) == 3


def test_four_photos_on_a_comment_is_a_400(api, report, other_user):
    r = comment_with(auth(api, other_user), report, *[make_image() for _ in range(4)])
    assert r.status_code == 400 and Comment.objects.count() == 0


def test_deleting_a_comment_deletes_its_photo_files(
    api, report, other_user, settings, django_capture_on_commit_callbacks
):
    client = auth(api, other_user)
    comment_id = comment_with(client, report, make_image(), make_image()).data["id"]
    with django_capture_on_commit_callbacks(execute=True):
        assert client.delete(f"/api/comments/{comment_id}/").status_code == 204
    assert ProofImage.objects.count() == 0 and proof_files(settings) == []


def test_hidden_comment_photos_are_hidden_from_the_public(api, report, other_user, moderator):
    comment_id = comment_with(auth(api, other_user), report, make_image()).data["id"]
    auth(api, moderator).post(f"/api/comments/{comment_id}/hide/")
    staff = auth(api, moderator).get(comments_url(report)).data["results"][0]
    assert len(staff["images"]) == 1
    api.force_authenticate(None)
    assert api.get(comments_url(report)).data["results"][0]["images"] == []


# ======================= the report itself =======================


def test_deleting_a_report_also_deletes_the_proof_photos(
    api, user, other_user, settings, django_capture_on_commit_callbacks
):
    report = make_report(user)
    put_vote(auth(api, other_user), report, "ALREADY_FIXED", make_image())
    comment_with(auth(api, other_user), report, make_image())
    assert len(proof_files(settings)) == 2
    with django_capture_on_commit_callbacks(execute=True):
        assert auth(api, user).delete(f"/api/reports/{report.id}/").status_code == 204
    assert Vote.objects.count() == 0 and Comment.objects.count() == 0
    assert proof_files(settings) == []  # no orphaned files left behind


# ======================= the database rule =======================


def test_a_photo_needs_exactly_one_parent(report, other_user):
    vote = Vote.objects.create(report=report, user=other_user, kind="STILL_EXISTS")
    comment = Comment.objects.create(report=report, author=other_user, body="x")
    for kwargs in ({}, {"vote": vote, "comment": comment}):
        with pytest.raises(IntegrityError), transaction.atomic():
            ProofImage.objects.create(image="proof/x.jpg", position=0, **kwargs)


def test_two_photos_cannot_share_a_position(report, other_user):
    vote = Vote.objects.create(report=report, user=other_user, kind="STILL_EXISTS")
    ProofImage.objects.create(vote=vote, image="proof/a.jpg", position=0)
    with pytest.raises(IntegrityError), transaction.atomic():
        ProofImage.objects.create(vote=vote, image="proof/b.jpg", position=0)
