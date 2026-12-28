"""Write-side rules. Views stay thin; anything that must always hold lives here."""

from datetime import timedelta

from django.conf import settings
from django.contrib.gis.geos import Point
from django.core.files.base import ContentFile
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import Throttled

from .models import Report, ReportImage, Status, StatusHistory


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
def create_report(*, user, title, description, category, latitude, longitude, address, images):
    """`images` are already-validated ProcessedImage objects (see images.py)."""
    enforce_daily_limit(user)
    report = Report.objects.create(
        title=title,
        description=description,
        category=category,
        reporter=user,
        location=Point(longitude, latitude, srid=4326),  # longitude first
        address=address,
    )
    for position, processed in enumerate(images):
        ReportImage.objects.create(
            report=report,
            position=position,
            image=ContentFile(processed.data, name=f"photo{processed.extension}"),
        )
    StatusHistory.objects.create(report=report, old_status="", new_status=Status.PENDING, changed_by=user)
    return report


def update_report(report, **fields):
    for name, value in fields.items():
        setattr(report, name, value)
    report.save()
    return report


@transaction.atomic
def delete_report(report):
    storage_names = [(image.image.storage, image.image.name) for image in report.images.all()]
    report.delete()

    def remove_files():
        for storage, name in storage_names:
            storage.delete(name)

    # Only delete the files if the database delete really committed.
    transaction.on_commit(remove_files)
