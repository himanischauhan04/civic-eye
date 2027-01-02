import pytest

from reports.models import Status
from tests.test_reports_api import make_report

pytestmark = pytest.mark.django_db


def numbers(response):
    """The three totals, without the per-category counts (those have their own tests)."""
    return {k: v for k, v in response.data.items() if k != "by_category"}


def test_anyone_can_read_the_three_numbers_without_logging_in(api, user):
    make_report(user, status=Status.PENDING)
    make_report(user, status=Status.IN_PROGRESS)
    make_report(user, status=Status.RESOLVED)
    r = api.get("/api/stats/")
    assert r.status_code == 200
    assert numbers(r) == {"filed": 3, "pending": 2, "resolved": 1}


def test_an_empty_site_is_all_zeros(api):
    assert numbers(api.get("/api/stats/")) == {"filed": 0, "pending": 0, "resolved": 0}


def test_rejected_reports_are_never_counted(api, user):
    make_report(user, status=Status.PENDING)
    make_report(user, status=Status.REJECTED)
    assert numbers(api.get("/api/stats/")) == {"filed": 1, "pending": 1, "resolved": 0}


def test_the_numbers_are_the_same_for_a_moderator_and_an_owner_with_a_rejected_report(api, user, moderator):
    make_report(user, status=Status.REJECTED)
    make_report(user, status=Status.RESOLVED)
    expected = {"filed": 1, "pending": 0, "resolved": 1}
    assert numbers(api.get("/api/stats/")) == expected
    api.force_authenticate(user)
    assert numbers(api.get("/api/stats/")) == expected  # the owner's own rejected report is not counted either
    api.force_authenticate(moderator)
    assert numbers(api.get("/api/stats/")) == expected


def test_every_open_status_counts_as_pending(api, user):
    for status in [Status.PENDING, Status.UNDER_REVIEW, Status.ACKNOWLEDGED, Status.IN_PROGRESS]:
        make_report(user, status=status)
    assert numbers(api.get("/api/stats/")) == {"filed": 4, "pending": 4, "resolved": 0}


def test_it_can_be_cached_for_a_minute(api):
    assert api.get("/api/stats/")["Cache-Control"] == "public, max-age=60"


def test_it_uses_a_fixed_number_of_queries(api, user, django_assert_num_queries):
    for _ in range(5):
        make_report(user)
    with django_assert_num_queries(2):
        api.get("/api/stats/")


def test_it_counts_public_reports_per_category(api, user):
    make_report(user, category="pothole")
    make_report(user, category="pothole", status=Status.RESOLVED)
    make_report(user, category="garbage")
    make_report(user, category="garbage", status=Status.REJECTED)  # never counted
    assert api.get("/api/stats/").data["by_category"] == {"pothole": 2, "garbage": 1}


def test_an_empty_site_has_no_category_counts(api):
    assert api.get("/api/stats/").data["by_category"] == {}
