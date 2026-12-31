"""Email codes: make, send and check the 6-digit codes used for sign-up and password reset.

Safety rules (each one has a test):
- The code is random (secrets), 6 digits, and only an HMAC hash of it is stored.
- It works once, for 10 minutes, and dies after 5 wrong guesses (1,000,000 possibilities is only safe with that).
- Asking for a new code kills the older ones; there is a 60 s pause between codes and a cap per hour.
- Wrong, expired, used and missing codes all look the same to the caller.
"""

import hashlib
import hmac
import logging
import math
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone

from .models import EmailCode

logger = logging.getLogger(__name__)


class CodeCooldown(Exception):
    """Too many or too quick requests. `retry_after` is in seconds."""

    def __init__(self, retry_after):
        super().__init__(retry_after)
        self.retry_after = max(1, int(retry_after))


class EmailSendFailed(Exception):
    pass


def hash_code(user_id, purpose, code):
    # Keyed with SECRET_KEY, so a leaked database alone cannot be used to test guesses offline.
    message = f"{user_id}:{purpose}:{code}".encode()
    return hmac.new(settings.SECRET_KEY.encode(), message, hashlib.sha256).hexdigest()


def _send(email, purpose, code):
    minutes = settings.EMAIL_CODE_TTL_MINUTES
    if purpose == EmailCode.Purpose.SIGNUP:
        subject = "Your CivicEye verification code"
        what = "verify your email address"
    else:
        subject = "Your CivicEye password reset code"
        what = "reset your password"
    body = (
        f"Your code to {what} is: {code}\n\n"
        f"It works for {minutes} minutes and can be used once.\n"
        "If you did not ask for this, you can ignore this email. Nobody can use the code without your email."
    )
    send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, [email], fail_silently=False)


def issue_code(user, purpose):
    """Create and email a new code. Raises CodeCooldown or EmailSendFailed."""
    now = timezone.now()
    recent = EmailCode.objects.filter(user=user, purpose=purpose, created_at__gt=now - timedelta(hours=1))
    last = recent.order_by("-created_at").first()
    if last:
        wait = settings.EMAIL_CODE_RESEND_SECONDS - (now - last.created_at).total_seconds()
        if wait > 0:
            raise CodeCooldown(math.ceil(wait))
    if recent.count() >= settings.EMAIL_CODE_MAX_PER_HOUR:
        oldest = recent.order_by("created_at").first()
        raise CodeCooldown(math.ceil(3600 - (now - oldest.created_at).total_seconds()))

    code = f"{secrets.randbelow(1_000_000):06d}"
    with transaction.atomic():
        # Older unused codes stop working the moment a new one is made.
        EmailCode.objects.filter(user=user, purpose=purpose, used_at__isnull=True).update(used_at=now)
        row = EmailCode.objects.create(
            user=user,
            purpose=purpose,
            code_hash=hash_code(user.pk, purpose, code),
            created_at=now,
            expires_at=now + timedelta(minutes=settings.EMAIL_CODE_TTL_MINUTES),
        )
    try:
        _send(user.email, purpose, code)
    except Exception as exc:
        row.delete()
        logger.error("Could not send %s email code to user %s: %s", purpose, user.pk, type(exc).__name__)
        raise EmailSendFailed from exc


def check_code(user, purpose, code, consume=True):
    """True if `code` is the live code. A wrong guess is counted; the 5th wrong guess kills the code.

    consume=False only checks (used by password reset, which validates the new password before spending the code).
    """
    now = timezone.now()
    with transaction.atomic():
        row = (
            EmailCode.objects.select_for_update()
            .filter(user=user, purpose=purpose, used_at__isnull=True, expires_at__gt=now)
            .order_by("-created_at")
            .first()
        )
        if row is None:
            return False
        if hmac.compare_digest(row.code_hash, hash_code(user.pk, purpose, code)):
            if consume:
                row.used_at = now
                row.save(update_fields=["used_at"])
            return True
        row.attempts += 1
        if row.attempts >= settings.EMAIL_CODE_MAX_ATTEMPTS:
            row.used_at = now
        row.save(update_fields=["attempts", "used_at"])
        return False
