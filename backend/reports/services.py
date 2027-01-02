"""Write-side rules. Views stay thin; anything that must always hold lives here."""

from datetime import timedelta

from django.conf import settings
from django.contrib.gis.geos import Point
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, Throttled, ValidationError

from . import policies, workflow
from .models import Follow, ProofImage, Report, ReportImage, Status, StatusHistory


def enforce_daily_limit(user):
    """At most MAX_REPORTS_PER_DAY new reports per user in any 24 hours."""
    limit = settings.MAX_REPORTS_PER_DAY
    since = timezone.now() - timedelta(days=1)
    recent = list(Report.objects.filter(reporter=user, created_at__gte=since).order_by("created_at")[:limit])
    if len(recent) >= limit:
        wait = int((recent[0].created_at + timedelta(days=1) - timezone.now()).total_seconds())
        hours = max(1, round(wait / 3600))
        raise Throttled(
            wait=max(wait, 1),
            detail=f"Daily limit of {limit} reports reached. Try again in about {hours} hour(s).",
        )


@transaction.atomic
def create_report(*, user, title, description, category, latitude, longitude, address, images, is_anonymous=False):
    """`images` are already-validated ProcessedImage objects (see images.py)."""
    enforce_daily_limit(user)
    report = Report.objects.create(
        title=title,
        description=description,
        category=category,
        reporter=user,
        location=Point(longitude, latitude, srid=4326),  # longitude first
        address=address,
        is_anonymous=is_anonymous,
    )
    for position, processed in enumerate(images):
        ReportImage.objects.create(
            report=report,
            position=position,
            image=ContentFile(processed.data, name=f"photo{processed.extension}"),
        )
    StatusHistory.objects.create(report=report, old_status="", new_status=Status.PENDING, changed_by=user)
    Follow.objects.create(report=report, user=user)  # you follow your own report from the start
    return report


def update_report(report, **fields):
    for name, value in fields.items():
        setattr(report, name, value)
    report.save()
    return report


@transaction.atomic
def delete_report(report):
    storage_names = [(image.image.storage, image.image.name) for image in report.images.all()]
    # Votes and comments go with the report, and so do THEIR photos: collect those files too, or they stay behind.
    proof = ProofImage.objects.filter(Q(vote__report=report) | Q(comment__report=report))
    storage_names += [(image.image.storage, image.image.name) for image in proof]
    report.delete()

    def remove_files():
        for storage, name in storage_names:
            storage.delete(name)

    # Only delete the files if the database delete really committed.
    transaction.on_commit(remove_files)


# ---------- photos of an existing report ----------

PHOTO_RULE = "You cannot change the photos of this report. Only the reporter can, and only while it is pending."


def _lock_for_photo_change(report, user):
    """Re-reads the report with a database lock, then checks the rules again on the FRESH row.

    Two things can happen between "the view looked at the report" and "we change its photos": a moderator can
    move it out of PENDING, or the same person can send two requests at once. The lock makes concurrent photo
    changes on one report wait their turn, and re-checking on the fresh row means a stale copy cannot sneak through.
    """
    locked = Report.objects.select_for_update().get(pk=report.pk)
    if not policies.can_edit(locked, user):
        raise PermissionDenied(PHOTO_RULE)
    return locked


@transaction.atomic
def add_images(report, user, images):
    """`images` are already-validated ProcessedImage objects. The report keeps at most MAX_IMAGES_PER_REPORT."""
    locked = _lock_for_photo_change(report, user)
    existing = list(locked.images.all())
    room = settings.MAX_IMAGES_PER_REPORT - len(existing)
    if len(images) > room:
        raise ValidationError(
            {
                "images": [
                    f"A report can have at most {settings.MAX_IMAGES_PER_REPORT} photos. "
                    f"It has {len(existing)}, so you can add {max(room, 0)} more."
                ]
            }
        )
    next_position = max((image.position for image in existing), default=-1) + 1
    for offset, processed in enumerate(images):
        ReportImage.objects.create(
            report=locked,
            position=next_position + offset,
            image=ContentFile(processed.data, name=f"photo{processed.extension}"),
        )
    return locked


@transaction.atomic
def remove_image(report, user, image):
    """Removes one photo. The last photo cannot be removed (a report always has at least one)."""
    locked = _lock_for_photo_change(report, user)
    if image.report_id != locked.pk:
        raise ValidationError({"detail": "That photo does not belong to this report."})
    remaining = list(locked.images.exclude(pk=image.pk))
    if not remaining:
        raise ValidationError(
            {"detail": "A report needs at least one photo. Add another photo before removing this one."}
        )

    storage, name = image.image.storage, image.image.name
    image.delete()
    # Close the gap so positions stay 0, 1, 2... and the first photo (the thumbnail) is always position 0.
    # Going upwards is safe: each photo moves into a position that was just freed.
    for new_position, other in enumerate(remaining):
        if other.position != new_position:
            other.position = new_position
            other.save(update_fields=["position"])

    # Delete the file only if the database change really committed.
    transaction.on_commit(lambda: storage.delete(name))
    return locked


# ---------- moderation ----------


@transaction.atomic
def change_status(report, user, new_status, note=""):
    """Moves a report to `new_status` and records who did it and why. The only code that changes a status.

    Works on a locked, freshly read row, so two moderators acting at the same moment are handled one after the
    other (the second one is judged against the status the first one left), and a stale copy cannot be used.
    """
    locked = Report.objects.select_for_update().get(pk=report.pk)
    old = locked.status
    if old in workflow.FINISHED and not user.is_admin:
        raise PermissionDenied("Only an admin can reopen a report that is resolved or rejected.")
    allowed = workflow.allowed_next(old, user)
    if not allowed:
        raise PermissionDenied("Only moderators and admins can change a report's status.")
    if new_status not in allowed:
        names = " or ".join(Status(s).label for s in allowed)
        raise ValidationError(
            {
                "status": [
                    f"A report that is {Status(old).label} cannot move to {Status(new_status).label}. Allowed: {names}."
                ]
            }
        )
    note = (note or "").strip()
    if workflow.note_required(old, new_status) and not note:
        raise ValidationError({"note": ["Say why. The reporter and everyone else will see this note."]})

    locked.status = new_status
    locked.resolved_at = timezone.now() if new_status == Status.RESOLVED else None  # reopening clears it
    locked.save(update_fields=["status", "resolved_at", "updated_at"])
    StatusHistory.objects.create(report=locked, old_status=old, new_status=new_status, changed_by=user, note=note)
    return locked
