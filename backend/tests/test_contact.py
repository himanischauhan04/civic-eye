import pytest
from django.core import mail
from django.core.cache import cache
from django.test import override_settings

pytestmark = pytest.mark.django_db

GOOD = {
    "name": "Ravi Kumar",
    "email": "ravi@example.com",
    "topic": "bug",
    "message": "The map does not load on my phone.",
}


@pytest.fixture(autouse=True)
def _fresh_throttle():
    cache.clear()  # the rate limit counter lives in the cache
    yield
    cache.clear()


@override_settings(SUPPORT_EMAIL="help@example.com")
def test_a_valid_message_is_emailed_to_support_with_reply_to_the_sender(api):
    r = api.post("/api/contact/", GOOD, format="json")
    assert r.status_code == 201
    assert len(mail.outbox) == 1
    sent = mail.outbox[0]
    assert sent.to == ["help@example.com"]
    assert sent.reply_to == ["ravi@example.com"]
    assert "The map does not load on my phone." in sent.body
    assert "Problem with the site" in sent.subject


@override_settings(SUPPORT_EMAIL="help@example.com")
def test_no_login_is_needed_and_a_logged_in_user_can_use_it_too(api, user):
    api.force_authenticate(user)
    assert api.post("/api/contact/", GOOD, format="json").status_code == 201


@override_settings(SUPPORT_EMAIL="help@example.com")
@pytest.mark.parametrize(
    "change",
    [
        {"name": ""},
        {"email": "not-an-email"},
        {"topic": "spam"},
        {"message": "short"},
        {"message": "x" * 2001},
        {"name": "n" * 101},
    ],
)
def test_bad_input_is_refused_and_nothing_is_sent(api, change):
    r = api.post("/api/contact/", {**GOOD, **change}, format="json")
    assert r.status_code == 400
    assert mail.outbox == []


@override_settings(SUPPORT_EMAIL="help@example.com")
def test_the_hidden_field_catches_bots_without_sending(api):
    r = api.post("/api/contact/", {**GOOD, "website": "http://spam.example"}, format="json")
    assert r.status_code == 201  # the bot is told it worked
    assert mail.outbox == []


@override_settings(SUPPORT_EMAIL="help@example.com")
def test_line_breaks_in_the_name_cannot_inject_email_headers(api):
    r = api.post("/api/contact/", {**GOOD, "name": "Ravi\nBcc: victim@example.com"}, format="json")
    assert r.status_code == 201
    sent = mail.outbox[0]
    assert "\n" not in sent.subject
    assert sent.bcc == []


@override_settings(SUPPORT_EMAIL="help@example.com")
def test_only_five_messages_an_hour_per_address(api):
    for _ in range(5):
        assert api.post("/api/contact/", GOOD, format="json").status_code == 201
    assert api.post("/api/contact/", GOOD, format="json").status_code == 429


@override_settings(SUPPORT_EMAIL="")
def test_without_a_support_address_it_says_it_is_not_set_up(api):
    r = api.post("/api/contact/", GOOD, format="json")
    assert r.status_code == 503
    assert mail.outbox == []


@override_settings(SUPPORT_EMAIL="help@example.com")
def test_a_mail_failure_gives_a_calm_503(api):
    with override_settings(EMAIL_BACKEND="tests.test_contact.BrokenBackend"):
        r = api.post("/api/contact/", GOOD, format="json")
    assert r.status_code == 503
    assert "try again" in r.data["detail"]


from django.core.mail.backends.base import BaseEmailBackend  # noqa: E402


class BrokenBackend(BaseEmailBackend):
    def send_messages(self, email_messages):
        raise OSError("network down")
