"""Who may do what with a report. The API sends these answers to the frontend as `permissions`."""

from .models import Status


def is_owner(report, user):
    return user.is_authenticated and report.reporter_id == user.id


def can_edit(report, user):
    # Only the reporter, and only while nobody has started working on it.
    return is_owner(report, user) and report.status == Status.PENDING


def can_delete(report, user):
    return can_edit(report, user)


def can_change_status(report, user):
    return user.is_authenticated and user.is_moderator


def permissions_for(report, user):
    return {
        "can_edit": can_edit(report, user),
        "can_delete": can_delete(report, user),
        "can_change_status": can_change_status(report, user),
    }
