"""Who may do what with a report. The API sends these answers to the frontend as `permissions`."""

from . import workflow
from .models import Status


def is_owner(report, user):
    return user.is_authenticated and report.reporter_id == user.id


def can_edit(report, user):
    # Only the reporter, and only while nobody has started working on it.
    return is_owner(report, user) and report.status == Status.PENDING


def can_delete(report, user):
    return can_edit(report, user)


def allowed_next_statuses(report, user):
    return workflow.allowed_next(report.status, user)


def can_change_status(report, user):
    # True only if there is a move this person may actually make. A moderator looking at a resolved report
    # gets False (only an admin can reopen it).
    return bool(allowed_next_statuses(report, user))


def permissions_for(report, user):
    return {
        "can_edit": can_edit(report, user),
        "can_delete": can_delete(report, user),
        "can_change_status": can_change_status(report, user),
        "allowed_next_statuses": allowed_next_statuses(report, user),
    }


# ---------- community (Step 8) ----------

CLOSED = "This report was rejected, so it is closed to new votes and comments."


def is_open_to_community(report):
    return report.status != Status.REJECTED


def can_vote(report, user):
    # Verifying your own report would prove nothing (decision D3).
    return user.is_authenticated and not is_owner(report, user) and is_open_to_community(report)


def can_comment(report, user):
    return user.is_authenticated and is_open_to_community(report)


def can_follow(report, user):
    return user.is_authenticated


def can_delete_comment(comment, user):
    return user.is_authenticated and comment.author_id == user.id


def can_hide_comment(user):
    return user.is_authenticated and user.is_moderator
