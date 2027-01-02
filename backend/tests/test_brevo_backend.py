import io
import json
import threading
import urllib.error
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock

import pytest
from django.core.mail import EmailMessage, get_connection, send_mail
from django.test import override_settings

from config.brevo_backend import BrevoEmailBackend

SETTINGS = {
    "EMAIL_BACKEND": "config.brevo_backend.BrevoEmailBackend",
    "BREVO_API_KEY": "test-key",
    "BREVO_API_URL": "https://api.brevo.test/v3/smtp/email",
    "EMAIL_TIMEOUT": 10,
    "DEFAULT_FROM_EMAIL": "CivicEye <sender@example.com>",
}
pytestmark = pytest.mark.django_db


class FakeResponse:
    def __init__(self, status=201):
        self.status = status

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


@override_settings(**SETTINGS)
def test_sends_one_https_post_with_the_key_in_a_header():
    with mock.patch("urllib.request.urlopen", return_value=FakeResponse()) as urlopen:
        sent = send_mail("Hello", "Your code is 123456", None, ["a@example.com"])
    assert sent == 1
    request = urlopen.call_args.args[0]
    assert request.full_url == "https://api.brevo.test/v3/smtp/email"
    assert request.get_method() == "POST"
    assert request.get_header("Api-key") == "test-key"
    assert request.get_header("Content-type") == "application/json"
    assert json.loads(request.data) == {
        "sender": {"email": "sender@example.com", "name": "CivicEye"},
        "to": [{"email": "a@example.com"}],
        "subject": "Hello",
        "textContent": "Your code is 123456",
    }
    assert urlopen.call_args.kwargs["timeout"] == 10


@override_settings(**SETTINGS)
def test_a_plain_sender_address_has_no_name():
    msg = EmailMessage("S", "B", "plain@example.com", ["a@example.com"])
    with mock.patch("urllib.request.urlopen", return_value=FakeResponse()) as urlopen:
        get_connection().send_messages([msg])
    assert json.loads(urlopen.call_args.args[0].data)["sender"] == {"email": "plain@example.com"}


@override_settings(**SETTINGS)
def test_an_error_from_brevo_is_raised_with_its_explanation():
    error = urllib.error.HTTPError(
        "https://api.brevo.test", 400, "Bad Request", {}, io.BytesIO(b'{"message":"Sender is not valid"}')
    )
    with mock.patch("urllib.request.urlopen", side_effect=error):
        with pytest.raises(RuntimeError, match="HTTP 400.*Sender is not valid"):
            send_mail("S", "B", None, ["a@example.com"])


@override_settings(**SETTINGS)
def test_network_failure_is_raised():
    with mock.patch("urllib.request.urlopen", side_effect=OSError("unreachable")):
        with pytest.raises(OSError):
            send_mail("S", "B", None, ["a@example.com"])


@override_settings(**SETTINGS)
def test_an_unexpected_success_code_counts_as_failure():
    with mock.patch("urllib.request.urlopen", return_value=FakeResponse(status=200)):
        with pytest.raises(RuntimeError, match="HTTP 200"):
            send_mail("S", "B", None, ["a@example.com"])


@override_settings(**SETTINGS)
def test_fail_silently_returns_zero_instead_of_raising():
    with mock.patch("urllib.request.urlopen", side_effect=OSError("down")):
        assert send_mail("S", "B", None, ["a@example.com"], fail_silently=True) == 0


@override_settings(**SETTINGS)
def test_the_body_with_the_code_is_never_logged(caplog):
    with mock.patch("urllib.request.urlopen", side_effect=OSError("down")):
        send_mail("S", "secret code 654321", None, ["a@example.com"], fail_silently=True)
    assert "654321" not in caplog.text


@override_settings(**SETTINGS)
def test_the_sign_up_code_goes_out_through_the_backend_and_a_failure_gives_503(api):
    body = {"email": "new@example.com", "display_name": "N", "password": "Str0ng-pass-123"}
    with mock.patch("urllib.request.urlopen", return_value=FakeResponse()) as urlopen:
        assert api.post("/api/auth/register/", body, format="json").status_code == 201
    payload = json.loads(urlopen.call_args.args[0].data)
    assert payload["to"] == [{"email": "new@example.com"}] and "verify your email" in payload["textContent"]
    from users.models import EmailCode

    EmailCode.objects.update(created_at="2020-01-01T00:00:00Z")
    with mock.patch("urllib.request.urlopen", side_effect=OSError("Network is unreachable")):
        assert api.post("/api/auth/register/", body, format="json").status_code == 503


def test_a_real_http_request_reaches_a_server_with_the_right_shape():
    seen = {}

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            seen["path"] = self.path
            seen["key"] = self.headers["api-key"]
            seen["body"] = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            self.send_response(201)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"messageId":"<1@x>"}')

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.handle_request, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/v3/smtp/email"
    with override_settings(**{**SETTINGS, "BREVO_API_URL": url}):
        assert BrevoEmailBackend().send_messages([EmailMessage("Subj", "Body 111111", None, ["x@example.com"])]) == 1
    server.server_close()
    assert seen["path"] == "/v3/smtp/email" and seen["key"] == "test-key"
    assert seen["body"]["textContent"] == "Body 111111"


@override_settings(**SETTINGS)
def test_a_reply_to_address_is_passed_on_to_brevo():
    with mock.patch("urllib.request.urlopen", return_value=FakeResponse()) as urlopen:
        EmailMessage("Hi", "Body", None, ["a@example.com"], reply_to=["Ravi <ravi@example.com>"]).send()
    body = json.loads(urlopen.call_args.args[0].data)
    assert body["replyTo"] == {"email": "ravi@example.com"}


@override_settings(**SETTINGS)
def test_no_reply_to_means_no_replyto_field():
    with mock.patch("urllib.request.urlopen", return_value=FakeResponse()) as urlopen:
        send_mail("Hi", "Body", None, ["a@example.com"])
    assert "replyTo" not in json.loads(urlopen.call_args.args[0].data)
