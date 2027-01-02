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
    # Hides the reporter from the public. The real account stays in `reporter`.
    is_anonymous = models.BooleanField(default=False)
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


# ---------- community: votes, comments, follows, proof photos (Step 8) ----------


class VoteKind(models.TextChoices):
    STILL_EXISTS = "STILL_EXISTS", "Still exists"
    ALREADY_FIXED = "ALREADY_FIXED", "Already fixed"
    INCORRECT = "INCORRECT", "Incorrect"


class Vote(models.Model):
    """One person's verdict on one report. Evidence only: a vote never changes the report's status."""

    report = models.ForeignKey(Report, on_delete=models.CASCADE, related_name="votes")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="votes")
    kind = models.CharField(max_length=20, choices=VoteKind.choices)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at", "-id"]
        constraints = [
            # The database itself guarantees "one vote per person per report", even if two requests race.
            models.UniqueConstraint(fields=["report", "user"], name="vote_one_per_user_per_report"),
            models.CheckConstraint(condition=Q(kind__in=VoteKind.values), name="vote_kind_valid"),
        ]
        indexes = [models.Index(fields=["report", "kind"], name="vote_report_kind_idx")]

    def __str__(self):
        return f"{self.user_id} says {self.kind} on report {self.report_id}"


class Comment(models.Model):
    report = models.ForeignKey(Report, on_delete=models.CASCADE, related_name="comments")
    # PROTECT, like Report.reporter: a person with comments cannot be deleted by accident.
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="comments")
    body = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)
    # Moderators hide a comment instead of deleting it, so there is a record and it can be restored.
    is_hidden = models.BooleanField(default=False)
    hidden_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    hidden_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [models.Index(fields=["report", "created_at"], name="comment_report_created_idx")]

    def __str__(self):
        return f"Comment {self.pk} on report {self.report_id}"


class Follow(models.Model):
    """ "Tell me when something happens to this report." Notifications arrive in a later step; for now it is a list."""

    report = models.ForeignKey(Report, on_delete=models.CASCADE, related_name="follows")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="follows")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["report", "user"], name="follow_one_per_user_per_report")]

    def __str__(self):
        return f"{self.user_id} follows report {self.report_id}"


def proof_image_path(instance, filename):
    extension = Path(filename).suffix.lower()
    now = timezone.now()
    return f"proof/{now:%Y/%m}/{uuid.uuid4().hex}{extension}"


class ProofImage(models.Model):
    """A photo attached to a vote OR a comment (never both, never neither: see the constraint)."""

    vote = models.ForeignKey(Vote, null=True, blank=True, on_delete=models.CASCADE, related_name="images")
    comment = models.ForeignKey(Comment, null=True, blank=True, on_delete=models.CASCADE, related_name="images")
    image = models.ImageField(upload_to=proof_image_path)
    position = models.PositiveSmallIntegerField()
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["position", "id"]
        constraints = [
            models.CheckConstraint(
                condition=(Q(vote__isnull=False) & Q(comment__isnull=True))
                | (Q(vote__isnull=True) & Q(comment__isnull=False)),
                name="proofimage_exactly_one_parent",
            ),
            models.UniqueConstraint(
                fields=["vote", "position"], condition=Q(vote__isnull=False), name="proof_vote_position"
            ),
            models.UniqueConstraint(
                fields=["comment", "position"], condition=Q(comment__isnull=False), name="proof_comment_position"
            ),
        ]

    def __str__(self):
        return f"Proof photo {self.pk}"
