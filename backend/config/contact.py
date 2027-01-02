"""The public Contact & Support form: POST /api/contact/ emails the message to SUPPORT_EMAIL.

Anyone may use it (no login), so it is protected three ways: a tight rate limit per IP (5 an hour), a hidden
"website" field that real people never fill in (bots do: we answer 201 and send nothing), and strict length limits.
The visitor's text only ever goes in the email BODY; the subject uses a short fixed topic plus the name with line
breaks removed, so nobody can inject extra email headers.
"""

import logging

from django.conf import settings
from django.core.mail import EmailMessage
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

logger = logging.getLogger(__name__)

TOPICS = {
    "support": "Help with my account or a report",
    "bug": "Problem with the site",
    "feedback": "Feedback or idea",
    "other": "Something else",
}


class ContactThrottle(AnonRateThrottle):
    scope = "contact"


class ContactSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    email = serializers.EmailField(max_length=254)
    topic = serializers.ChoiceField(choices=list(TOPICS))
    message = serializers.CharField(min_length=10, max_length=2000)
    # Honeypot: hidden in the page. Humans leave it empty.
    website = serializers.CharField(required=False, allow_blank=True, max_length=200)


def _one_line(text: str) -> str:
    return " ".join(text.split())


class ContactView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ContactThrottle]

    def post(self, request):
        serializer = ContactSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if data.get("website"):
            return Response({"detail": "Thanks, your message was sent."}, status=status.HTTP_201_CREATED)  # a bot
        if not settings.SUPPORT_EMAIL:
            return Response(
                {"detail": "The contact form is not set up yet. Please try again later."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        name = _one_line(data["name"])
        message = EmailMessage(
            subject=f"[CivicEye] {TOPICS[data['topic']]} - {name}"[:150],
            body=f"From: {name} <{data['email']}>\nTopic: {TOPICS[data['topic']]}\n\n{data['message']}\n",
            to=[settings.SUPPORT_EMAIL],
            reply_to=[data["email"]],
        )
        try:
            message.send()
        except Exception:
            logger.exception("Could not send a contact-form message")
            return Response(
                {"detail": "Could not send your message right now. Please try again in a few minutes."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({"detail": "Thanks, your message was sent."}, status=status.HTTP_201_CREATED)
