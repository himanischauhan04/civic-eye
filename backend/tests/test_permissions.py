import pytest
from django.contrib.auth.models import AnonymousUser
from rest_framework.test import APIRequestFactory

from users.models import User
from users.permissions import IsAdmin, IsModerator

pytestmark = pytest.mark.django_db


def request_as(user):
    request = APIRequestFactory().get("/")
    request.user = user
    return request


def make(role):
    return User.objects.create_user(f"{role}@example.com", "pw-12345678", display_name=role, role=role)


@pytest.mark.parametrize(
    "role,moderator_ok,admin_ok",
    [("citizen", False, False), ("moderator", True, False), ("admin", True, True)],
)
def test_role_permissions_are_cumulative(role, moderator_ok, admin_ok):
    request = request_as(make(role))
    assert IsModerator().has_permission(request, None) is moderator_ok
    assert IsAdmin().has_permission(request, None) is admin_ok


def test_anonymous_has_no_role_permissions():
    request = request_as(AnonymousUser())
    assert IsModerator().has_permission(request, None) is False
    assert IsAdmin().has_permission(request, None) is False
