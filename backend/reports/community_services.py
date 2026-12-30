"""Votes, comments, follows and proof photos. Same pattern as services.py: lock, re-check, then write."""

from django.conf import settings
from django.core.files.base import ContentFile
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from . import policies
from .models import Comment, Follow, ProofImage, Report, Vote


def _lock_report(report_id):
    """Re-reads the report with a database lock so the rules below are judged on its CURRENT state.

    Without this, a moderator could reject a report in the instant between "the view checked it" and "the vote was
    saved", and the vote would slip onto a closed report.
    """
    return Report.objects.select_for_update().get(pk=report_id)


def _file_names(images):
    return [(image.image.storage, image.image.name) for image in images]


def _delete_files_after_commit(files):
    def remove():
        for storage, name in files:
            storage.delete(name)

    # Only delete files if the database change really committed.
    transaction.on_commit(remove)


def _attach_photos(*, vote=None, comment=None, images, existing=0):
    for offset, processed in enumerate(images):
        ProofImage.objects.create(
            vote=vote,
            comment=comment,
            position=existing + offset,
            image=ContentFile(processed.data, name=f"photo{processed.extension}"),
        )


def _check_photo_room(existing, images):
    room = settings.MAX_PROOF_IMAGES - existing
    if len(images) > room:
        raise ValidationError(
            {
                "images": [
                    f"At most {settings.MAX_PROOF_IMAGES} photos. You already have {existing}, "
                    f"so you can add {max(room, 0)} more."
                ]
            }
        )


# ---------- votes ----------


@transaction.atomic
def set_vote(report, user, kind, images=()):
    """Creates or changes the user's vote. Photos are added; a DIFFERENT verdict drops the old photos
    (they were proof of the old claim). Returns the vote."""
    locked = _lock_report(report.pk)
    if user.is_authenticated and policies.is_owner(locked, user):
        raise PermissionDenied("You cannot verify your own report.")
    if not policies.can_vote(locked, user):
        raise PermissionDenied(policies.CLOSED)

    vote = Vote.objects.filter(report=locked, user=user).first()
    if vote is None:
        _check_photo_room(0, images)
        vote = Vote.objects.create(report=locked, user=user, kind=kind)
        _attach_photos(vote=vote, images=images)
        return vote

    old_files = []
    if vote.kind != kind:
        old_files = _file_names(vote.images.all())
        vote.images.all().delete()
    existing = vote.images.count()
    _check_photo_room(existing, images)
    vote.kind = kind
    vote.save(update_fields=["kind", "updated_at"])
    _attach_photos(vote=vote, images=images, existing=existing)
    if old_files:
        _delete_files_after_commit(old_files)
    return vote


@transaction.atomic
def withdraw_vote(report, user):
    """Removes the user's vote and its photos. Always allowed, even on a rejected report."""
    vote = Vote.objects.filter(report=report, user=user).first()
    if vote is None:
        return False
    files = _file_names(vote.images.all())
    vote.delete()
    _delete_files_after_commit(files)
    return True


# ---------- comments ----------


@transaction.atomic
def add_comment(report, user, body, images=()):
    locked = _lock_report(report.pk)
    if not policies.can_comment(locked, user):
        raise PermissionDenied(policies.CLOSED)
    _check_photo_room(0, images)
    comment = Comment.objects.create(report=locked, author=user, body=body)
    _attach_photos(comment=comment, images=images)
    Follow.objects.get_or_create(report=locked, user=user)  # commenting means you care about the answer
    return comment


@transaction.atomic
def delete_comment(comment, user):
    if not policies.can_delete_comment(comment, user):
        raise PermissionDenied("You can only delete your own comments.")
    files = _file_names(comment.images.all())
    comment.delete()
    _delete_files_after_commit(files)


@transaction.atomic
def set_comment_hidden(comment, user, hidden):
    """Hide or restore a comment (moderators and admins). Hiding twice changes nothing."""
    if not policies.can_hide_comment(user):
        raise PermissionDenied("Only moderators and admins can hide comments.")
    locked = Comment.objects.select_for_update().get(pk=comment.pk)
    if locked.is_hidden != hidden:
        locked.is_hidden = hidden
        locked.hidden_by = user if hidden else None
        locked.hidden_at = timezone.now() if hidden else None
        locked.save(update_fields=["is_hidden", "hidden_by", "hidden_at"])
    return locked


# ---------- follows ----------


def follow(report, user):
    Follow.objects.get_or_create(report=report, user=user)  # safe to repeat; the unique constraint stops duplicates


def unfollow(report, user):
    Follow.objects.filter(report=report, user=user).delete()
