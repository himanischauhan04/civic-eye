import uuid
from pathlib import Path

from django.conf import settings
from django.contrib.gis.db import models as gis_models
from django.db import models
from django.db.models import Q
from django.utils import timezone


class Category(models.Model):
    name = models.CharField(max_length=50, unique=True)
    slug = models.SlugField(unique=True)
    description = models.TextField(blank=True)
    icon = models.CharField(max_length=30, blank=True, help_text="Name of a Lucide icon, used by the frontend.")
    is_active = models.BooleanField(default=True)
    sort_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "name"]
        verbose_name_plural = "categories"

    def __str__(self):
        return self.name


class Status(models.TextChoices):
    PENDING = "PENDING", "Pending"
    UNDER_REVIEW = "UNDER_REVIEW", "Under review"
    ACKNOWLEDGED = "ACKNOWLEDGED", "Acknowledged"
    IN_PROGRESS = "IN_PROGRESS", "In progress"
    RESOLVED = "RESOLVED", "Resolved"
    REJECTED = "REJECTED", "Rejected"


class Report(models.Model):
    title = models.CharField(max_length=120)
    description = models.TextField()
    # PROTECT: a category or user with reports cannot be deleted by accident.
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="reports")
    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="reports")
    # geography=True: distances are measured in metres on the Earth's surface.
    # Point(x, y) means Point(LONGITUDE, LATITUDE). Longitude first!
    location = gis_models.PointField(geography=True, srid=4326)
    address = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["status", "-created_at"], name="report_status_created_idx"),
            models.Index(fields=["category", "status"], name="report_category_status_idx"),
            models.Index(fields=["reporter", "-created_at"], name="report_reporter_created_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=Status.values),
                name="report_status_valid",
            ),
        ]

    def __str__(self):
        return f"#{self.pk} {self.title}"

    @property
    def latitude(self):
        return self.location.y

    @property
    def longitude(self):
        return self.location.x


def report_image_path(instance, filename):
    """A random file name: never trust or reveal the name the user's phone gave the file."""
    extension = Path(filename).suffix.lower()
    now = timezone.now()
    return f"reports/{now:%Y/%m}/{uuid.uuid4().hex}{extension}"


class ReportImage(models.Model):
    report = models.ForeignKey(Report, on_delete=models.CASCADE, related_name="images")
    image = models.ImageField(upload_to=report_image_path)
    position = models.PositiveSmallIntegerField()
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["position"]
        constraints = [
            models.UniqueConstraint(fields=["report", "position"], name="reportimage_unique_position"),
        ]

    def __str__(self):
        return f"Image {self.position} of report {self.report_id}"


class StatusHistory(models.Model):
    """Append-only log of status changes. Rows are never edited or deleted."""

    report = models.ForeignKey(Report, on_delete=models.CASCADE, related_name="history")
    old_status = models.CharField(max_length=20, blank=True)
    new_status = models.CharField(max_length=20, choices=Status.choices)
    changed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    note = models.TextField(blank=True)
    changed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["changed_at", "id"]
        verbose_name_plural = "status history"
        indexes = [models.Index(fields=["report", "changed_at"], name="statushistory_report_time_idx")]

    def __str__(self):
        return f"Report {self.report_id}: {self.old_status or '-'} -> {self.new_status}"
