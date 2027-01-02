"""A Django email backend that sends through Brevo's HTTPS API instead of SMTP.

Why: free Render web services block the SMTP ports (25, 465, 587), so `send_mail` over SMTP fails there with
"Network is unreachable". An HTTPS request on port 443 is allowed. Because this is a normal Django email backend,
the rest of the code (users/codes.py calling `send_mail`) does not change at all.
"""

import json
import logging
import urllib.error
import urllib.request
from email.utils import parseaddr

from django.conf import settings
from django.core.mail.backends.base import BaseEmailBackend

logger = logging.getLogger(__name__)


class BrevoEmailBackend(BaseEmailBackend):
    def send_messages(self, email_messages):
        sent = 0
        for message in email_messages:
            try:
                self._send(message)
            except Exception as exc:
                # Log what went wrong, but never the message body (it holds the code).
                logger.error("Brevo email failed: %s", exc)
                if not self.fail_silently:
                    raise
            else:
                sent += 1
        return sent

    def _send(self, message):
        name, address = parseaddr(message.from_email or settings.DEFAULT_FROM_EMAIL)
        sender = {"email": address}
        if name:
            sender["name"] = name
        payload = {
            "sender": sender,
            "to": [{"email": recipient} for recipient in message.to],
            "subject": message.subject,
            "textContent": message.body,
        }
        if message.reply_to:
            # Lets "Reply" in the inbox go to the person who wrote, e.g. from the contact form.
            payload["replyTo"] = {"email": parseaddr(message.reply_to[0])[1]}
        request = urllib.request.Request(
            settings.BREVO_API_URL,
            data=json.dumps(payload).encode(),
            method="POST",
            headers={
                "api-key": settings.BREVO_API_KEY,
                "content-type": "application/json",
                "accept": "application/json",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=settings.EMAIL_TIMEOUT) as response:
                if response.status != 201:
                    raise RuntimeError(f"Brevo answered HTTP {response.status}")
        except urllib.error.HTTPError as exc:
            # Brevo explains problems in a JSON body, e.g. "sender not valid" or "key not found".
            detail = exc.read().decode(errors="replace")[:300]
            raise RuntimeError(f"Brevo answered HTTP {exc.code}: {detail}") from exc
