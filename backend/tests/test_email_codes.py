import re
from datetime import timedelta
from unittest import mock

import pytest
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core import mail
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from users.codes import CodeCooldown, EmailSendFailed, check_code, hash_code, issue_code
from users.models import EmailCode

User = get_user_model()
pytestmark = pytest.mark.django_db

PW = "Str0ng-pass-123"
SIGNUP = EmailCode.Purpose.SIGNUP
RESET = EmailCode.Purpose.RESET
REGISTER = {"email": "new@example.com", "display_name": "New User", "password": PW}


def last_code():
    return re.search(r"\b(\d{6})\b", mail.outbox[-1].body).group(1)


def skip_cooldown(user=None):
    """Pretend the last code was asked for a while ago (so the 60 second pause is over)."""
    EmailCode.objects.update(created_at=timezone.now() - timedelta(seconds=120))


def verify(api, email="new@example.com", code="000000"):
    return api.post("/api/auth/verify-email/", {"email": email, "code": code}, format="json")


def unverified_user(api):
    api.post("/api/auth/register/", REGISTER, format="json")
    return User.objects.get(email="new@example.com")


# ---- sign-up flow ----


def test_the_stored_code_is_a_hash_not_the_code(api):
    user = unverified_user(api)
    code = last_code()
    row = EmailCode.objects.get(user=user)
    assert row.code_hash != code and code not in row.code_hash
    assert row.code_hash == hash_code(user.pk, SIGNUP, code)
    assert len(code) == 6 and code.isdigit()


def test_the_hash_depends_on_user_and_purpose():
    assert hash_code(1, SIGNUP, "123456") != hash_code(2, SIGNUP, "123456")
    assert hash_code(1, SIGNUP, "123456") != hash_code(1, RESET, "123456")


def test_the_right_code_verifies_and_logs_in(api):
    unverified_user(api)
    r = verify(api, code=last_code())
    assert r.status_code == 200
    assert r.data["access"] and r.data["user"]["email"] == "new@example.com"
    assert settings.REFRESH_COOKIE_NAME in r.cookies
    assert User.objects.get(email="new@example.com").email_verified is True


def test_a_code_works_only_once(api):
    unverified_user(api)
    code = last_code()
    assert verify(api, code=code).status_code == 200
    assert verify(api, code=code).status_code == 400


def test_wrong_code_is_rejected_with_a_generic_message(api):
    unverified_user(api)
    wrong = "000000" if last_code() != "000000" else "111111"
    r = verify(api, code=wrong)
    assert r.status_code == 400
    assert "wrong or has expired" in r.data["detail"]
    assert User.objects.get(email="new@example.com").email_verified is False


def test_five_wrong_guesses_kill_the_code_even_for_the_right_one(api):
    unverified_user(api)
    right = last_code()
    wrong = "000000" if right != "000000" else "111111"
    for _ in range(settings.EMAIL_CODE_MAX_ATTEMPTS):
        assert verify(api, code=wrong).status_code == 400
    assert verify(api, code=right).status_code == 400
    assert User.objects.get(email="new@example.com").email_verified is False


def test_four_wrong_guesses_do_not_kill_it(api):
    unverified_user(api)
    right = last_code()
    wrong = "000000" if right != "000000" else "111111"
    for _ in range(settings.EMAIL_CODE_MAX_ATTEMPTS - 1):
        verify(api, code=wrong)
    assert verify(api, code=right).status_code == 200


def test_an_expired_code_is_rejected(api):
    user = unverified_user(api)
    EmailCode.objects.filter(user=user).update(expires_at=timezone.now() - timedelta(seconds=1))
    assert verify(api, code=last_code()).status_code == 400


def test_unknown_address_and_already_verified_look_the_same_as_a_wrong_code(api, user):
    unknown = verify(api, email="nobody@example.com", code="123456")
    done = verify(api, email="asha@example.com", code="123456")
    assert unknown.status_code == done.status_code == 400
    assert unknown.data == done.data


@pytest.mark.parametrize("code", ["12345", "1234567", "abcdef", "", "12 456"])
def test_malformed_codes_are_rejected_before_any_lookup(api, code):
    unverified_user(api)
    r = verify(api, code=code)
    assert r.status_code == 400 and "code" in r.data
    assert EmailCode.objects.get().attempts == 0


def test_a_new_code_kills_the_old_one(api):
    user = unverified_user(api)
    old = last_code()
    skip_cooldown()
    assert api.post("/api/auth/resend-code/", {"email": user.email}, format="json").status_code == 200
    new = last_code()
    assert len(mail.outbox) == 2
    if old != new:
        assert verify(api, code=old).status_code == 400
    assert verify(api, code=new).status_code == 200


def test_signing_up_again_before_verifying_replaces_the_attempt(api):
    unverified_user(api)
    skip_cooldown()
    r = api.post(
        "/api/auth/register/", {**REGISTER, "display_name": "Second", "password": "An0ther-pass-456"}, format="json"
    )
    assert r.status_code == 201
    assert User.objects.filter(email="new@example.com").count() == 1
    assert verify(api, code=last_code()).data["user"]["display_name"] == "Second"
    login = APIClient().post("/api/auth/login/", {"email": "new@example.com", "password": "An0ther-pass-456"})
    assert login.status_code == 200


def test_signing_up_with_a_verified_address_is_still_refused(api, user):
    r = api.post("/api/auth/register/", {**REGISTER, "email": "asha@example.com"}, format="json")
    assert r.status_code == 400 and "email" in r.data
    assert mail.outbox == []


def test_only_the_emailed_code_works_there_is_no_master_code(api):
    with mock.patch("users.codes.secrets.randbelow", return_value=123456):
        unverified_user(api)
    assert last_code() == "123456"
    assert verify(api, code="999999").status_code == 400
    assert verify(api, code="000000").status_code == 400
    assert verify(api, code="123456").status_code == 200


def test_a_leftover_signup_code_cannot_be_used_once_the_account_is_verified(api):
    user = unverified_user(api)
    code = last_code()
    User.objects.filter(pk=user.pk).update(email_verified=True)  # e.g. an admin verified it by hand
    r = verify(api, code=code)
    assert r.status_code == 400 and "access" not in r.data


def test_the_migration_files_match_the_models():
    from django.core.management import call_command

    call_command("makemigrations", "--check", "--dry-run", verbosity=0)


# ---- login block ----


def test_unverified_account_cannot_log_in_but_is_told_why(api):
    unverified_user(api)
    r = api.post("/api/auth/login/", {"email": "new@example.com", "password": PW}, format="json")
    assert r.status_code == 403
    assert r.data["code"] == "email_not_verified" and r.data["email"] == "new@example.com"
    assert settings.REFRESH_COOKIE_NAME not in r.cookies


def test_unverified_account_with_wrong_password_just_gets_401(api):
    unverified_user(api)
    r = api.post("/api/auth/login/", {"email": "new@example.com", "password": "nope-nope-1"}, format="json")
    assert r.status_code == 401


# ---- sending rules ----


def test_two_codes_in_a_row_need_a_pause(api):
    user = unverified_user(api)
    with pytest.raises(CodeCooldown) as e:
        issue_code(user, SIGNUP)
    assert 1 <= e.value.retry_after <= settings.EMAIL_CODE_RESEND_SECONDS


def test_register_again_inside_the_pause_is_429_with_seconds(api):
    unverified_user(api)
    r = api.post("/api/auth/register/", REGISTER, format="json")
    assert r.status_code == 429 and r.data["retry_after"] >= 1


def test_resend_inside_the_pause_sends_nothing_and_looks_normal(api):
    user = unverified_user(api)
    r = api.post("/api/auth/resend-code/", {"email": user.email}, format="json")
    assert r.status_code == 200
    assert len(mail.outbox) == 1


def test_hourly_cap_per_account_and_purpose(api):
    user = unverified_user(api)
    for _ in range(settings.EMAIL_CODE_MAX_PER_HOUR - 1):
        skip_cooldown()
        issue_code(user, SIGNUP)
    assert EmailCode.objects.filter(user=user).count() == settings.EMAIL_CODE_MAX_PER_HOUR
    skip_cooldown()
    with pytest.raises(CodeCooldown):
        issue_code(user, SIGNUP)
    issue_code(user, RESET)  # another purpose has its own allowance


def test_resend_never_reveals_who_has_an_account(api, user):
    pending = unverified_user(api)
    skip_cooldown()
    a = api.post("/api/auth/resend-code/", {"email": pending.email}, format="json")
    b = api.post("/api/auth/resend-code/", {"email": "nobody@example.com"}, format="json")
    c = api.post("/api/auth/resend-code/", {"email": user.email}, format="json")  # already verified
    assert a.status_code == b.status_code == c.status_code == 200
    assert a.data == b.data == c.data
    assert len(mail.outbox) == 2  # the first sign-up mail and one resend: nothing for the other two


def test_if_the_email_cannot_be_sent_nothing_is_kept_and_the_user_is_told(api):
    with mock.patch("users.codes.send_mail", side_effect=OSError("smtp down")):
        r = api.post("/api/auth/register/", REGISTER, format="json")
    assert r.status_code == 503
    assert EmailCode.objects.count() == 0
    # and the person can simply try again
    assert api.post("/api/auth/register/", REGISTER, format="json").status_code == 201


def test_send_failure_is_reported_as_an_exception_by_the_service(api):
    user = unverified_user(api)
    skip_cooldown()
    with mock.patch("users.codes.send_mail", side_effect=OSError), pytest.raises(EmailSendFailed):
        issue_code(user, SIGNUP)


def test_the_code_is_never_written_to_the_log(api, caplog):
    with mock.patch("users.codes.send_mail", side_effect=OSError("boom")):
        api.post("/api/auth/register/", REGISTER, format="json")
    assert "boom" not in caplog.text  # only the error type is logged


def test_asking_for_codes_is_limited_per_ip(api):
    codes = [
        api.post("/api/auth/resend-code/", {"email": f"x{i}@example.com"}, format="json").status_code for i in range(21)
    ]
    # the per-minute auth limit (10) trips first, which is also fine: the point is it cannot be hammered
    assert 429 in codes


# ---- forgot / reset password ----


def test_forgot_password_sends_a_code_to_a_verified_account_only(api, user):
    pending = unverified_user(api)
    mail.outbox.clear()
    r1 = api.post("/api/auth/forgot-password/", {"email": "asha@example.com"}, format="json")
    r2 = api.post("/api/auth/forgot-password/", {"email": "nobody@example.com"}, format="json")
    r3 = api.post("/api/auth/forgot-password/", {"email": pending.email}, format="json")
    assert r1.status_code == r2.status_code == r3.status_code == 200
    assert r1.data == r2.data == r3.data
    assert [m.to for m in mail.outbox] == [["asha@example.com"]]
    assert "reset your password" in mail.outbox[0].body


def reset(api, code, new_password="N3w-strong-pass-9", email="asha@example.com"):
    return api.post(
        "/api/auth/reset-password/", {"email": email, "code": code, "new_password": new_password}, format="json"
    )


def test_reset_changes_the_password(api, user):
    api.post("/api/auth/forgot-password/", {"email": user.email}, format="json")
    r = reset(api, last_code())
    assert r.status_code == 200
    assert api.post("/api/auth/login/", {"email": user.email, "password": PW}, format="json").status_code == 401
    assert (
        api.post("/api/auth/login/", {"email": user.email, "password": "N3w-strong-pass-9"}, format="json").status_code
        == 200
    )


def test_reset_logs_out_every_existing_session(api, user):
    refresh = api.post("/api/auth/login/", {"email": user.email, "password": PW}, format="json")
    assert OutstandingToken.objects.filter(user=user).count() == 1
    api.post("/api/auth/forgot-password/", {"email": user.email}, format="json")
    assert reset(APIClient(), last_code()).status_code == 200
    assert BlacklistedToken.objects.filter(token__user=user).count() == 1
    assert refresh.status_code == 200


def test_a_weak_new_password_does_not_burn_the_code(api, user):
    api.post("/api/auth/forgot-password/", {"email": user.email}, format="json")
    code = last_code()
    weak = reset(api, code, new_password="12345678")
    assert weak.status_code == 400 and "new_password" in weak.data
    assert EmailCode.objects.get().used_at is None and EmailCode.objects.get().attempts == 0
    assert reset(api, code).status_code == 200


def test_reset_code_is_single_use(api, user):
    api.post("/api/auth/forgot-password/", {"email": user.email}, format="json")
    code = last_code()
    assert reset(api, code).status_code == 200
    assert reset(api, code, new_password="Another-pass-77").status_code == 400


def test_reset_wrong_code_and_unknown_address_look_alike(api, user):
    api.post("/api/auth/forgot-password/", {"email": user.email}, format="json")
    wrong = "000000" if last_code() != "000000" else "111111"
    a = reset(api, wrong)
    b = reset(api, "123456", email="nobody@example.com")
    assert a.status_code == b.status_code == 400
    assert a.data == b.data


def test_reset_five_wrong_guesses_kill_the_code(api, user):
    api.post("/api/auth/forgot-password/", {"email": user.email}, format="json")
    right = last_code()
    wrong = "000000" if right != "000000" else "111111"
    for _ in range(settings.EMAIL_CODE_MAX_ATTEMPTS):
        reset(api, wrong)
    assert reset(api, right).status_code == 400
    assert api.post("/api/auth/login/", {"email": user.email, "password": PW}, format="json").status_code == 200


def test_a_signup_code_cannot_reset_a_password(api, user):
    issue_code(user, SIGNUP)
    assert reset(api, last_code()).status_code == 400


def test_a_reset_code_cannot_verify_an_email(api):
    user = unverified_user(api)
    skip_cooldown()
    issue_code(user, RESET)
    assert verify(api, code=last_code()).status_code == 400


def test_check_code_without_consuming_leaves_it_usable(api, user):
    issue_code(user, RESET)
    code = last_code()
    assert check_code(user, RESET, code, consume=False) is True
    assert check_code(user, RESET, code) is True
    assert check_code(user, RESET, code) is False


# ---- who counts as verified ----


def test_accounts_made_by_code_or_admin_are_verified(db):
    assert User.objects.create_user("a@example.com", PW, display_name="A").email_verified is True
    assert User.objects.create_superuser("s@example.com", PW, display_name="S").email_verified is True


def test_the_admin_site_marks_new_users_verified(client, db):
    admin = User.objects.create_superuser("root@example.com", PW, display_name="Root")
    client.force_login(admin)
    r = client.post(
        "/admin/users/user/add/",
        {"email": "made@example.com", "display_name": "Made", "role": "citizen", "password1": PW, "password2": PW},
    )
    assert r.status_code == 302
    assert User.objects.get(email="made@example.com").email_verified is True


@pytest.mark.django_db(transaction=True)
def test_the_migration_marks_existing_users_verified_and_new_ones_not():
    executor = MigrationExecutor(connection)
    executor.migrate([("users", "0001_initial")])
    old_apps = executor.loader.project_state([("users", "0001_initial")]).apps
    Old = old_apps.get_model("users", "User")
    Old.objects.create(email="old@example.com", display_name="Old", password="x")

    executor = MigrationExecutor(connection)
    executor.migrate(executor.loader.graph.leaf_nodes())
    assert User.objects.get(email="old@example.com").email_verified is True
    new = User(email="fresh@example.com", display_name="Fresh")
    assert new.email_verified is False  # the default for new rows
