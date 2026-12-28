import django_filters
from rest_framework.exceptions import NotAuthenticated

from .models import Report, Status


class ReportFilter(django_filters.FilterSet):
    category = django_filters.CharFilter(field_name="category__slug")
    status = django_filters.ChoiceFilter(choices=Status.choices)
    mine = django_filters.BooleanFilter(method="filter_mine")

    class Meta:
        model = Report
        fields = ["category", "status", "mine"]

    def filter_mine(self, queryset, name, value):
        if not value:
            return queryset
        user = self.request.user
        if not user.is_authenticated:
            raise NotAuthenticated()
        return queryset.filter(reporter=user)


class MapFilter(django_filters.FilterSet):
    """The map and "near me" endpoints only filter by category and status."""

    category = django_filters.CharFilter(field_name="category__slug")
    status = django_filters.ChoiceFilter(choices=Status.choices)

    class Meta:
        model = Report
        fields = ["category", "status"]
