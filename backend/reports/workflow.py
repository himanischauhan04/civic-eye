"""The status workflow, as plain data and pure functions (no database), so it is easy to read and to test.

    Pending -> Under review -> Acknowledged -> In progress -> Resolved
       \\___________\\______________\\______________\\--> Rejected (from any open status)

Moderators move a report one step forward, or reject it. Only an admin can reopen a finished report.
"""

from .models import Status

# The one step forward from each open status.
FORWARD = {
    Status.PENDING: Status.UNDER_REVIEW,
    Status.UNDER_REVIEW: Status.ACKNOWLEDGED,
    Status.ACKNOWLEDGED: Status.IN_PROGRESS,
    Status.IN_PROGRESS: Status.RESOLVED,
}
FINISHED = (Status.RESOLVED, Status.REJECTED)
REOPEN_TO = Status.UNDER_REVIEW  # a reopened report goes back to be looked at again
MAX_NOTE_LENGTH = 500


def allowed_next(status, user):
    """The statuses this person may move a report in `status` to. Empty means no move at all."""
    if not (user.is_authenticated and user.is_moderator):
        return []
    if status in FINISHED:
        return [REOPEN_TO] if user.is_admin else []
    return [FORWARD[status], Status.REJECTED]


def is_reopen(old, new):
    return old in FINISHED and new == REOPEN_TO


def note_required(old, new):
    """The public history shows the note, so a rejection or a reopening must say why."""
    return new == Status.REJECTED or is_reopen(old, new)
