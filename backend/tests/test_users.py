import pytest
from django.contrib.auth import authenticate, get_user_model
from django.db import IntegrityError

User = get_user_model()
pytestmark = pytest.mark.django_db


def test_create_user_lowercases_email_and_hashes_password():
    user = User.objects.create_user("Himani@Example.COM", "S3cure-pass!", display_name="Himani")
    assert user.email == "himani@example.com"
    assert user.password != "S3cure-pass!"
    assert user.check_password("S3cure-pass!")
    assert user.role == User.Role.CITIZEN
    assert not user.is_staff


def test_duplicate_email_with_different_case_is_rejected():
    User.objects.create_user("a@example.com", "pw-12345678", display_name="A")
    with pytest.raises(IntegrityError):
        User.objects.create_user("A@EXAMPLE.com", "pw-12345678", display_name="A2")


def test_superuser_is_admin_and_staff():
    user = User.objects.create_superuser("root@example.com", "pw-12345678", display_name="Root")
    assert user.role == User.Role.ADMIN
    assert user.is_staff and user.is_superuser
    assert user.is_admin and user.is_moderator


def test_missing_email_raises():
    with pytest.raises(ValueError):
        User.objects.create_user("", "pw-12345678", display_name="X")


def test_authenticate_is_case_insensitive():
    User.objects.create_user("login@example.com", "pw-12345678", display_name="L")
    assert authenticate(username="LOGIN@Example.com", password="pw-12345678") is not None
    assert authenticate(username="login@example.com", password="wrong") is None
