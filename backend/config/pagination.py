from rest_framework.pagination import PageNumberPagination


class StandardPagination(PageNumberPagination):
    """?page=2&page_size=50. Default 20 per page, never more than 100 (see API_CONTRACT.md)."""

    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100
