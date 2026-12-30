from rest_framework.throttling import AnonRateThrottle, ScopedRateThrottle


class MapRateThrottle(AnonRateThrottle):
    scope = "map"


class WriteScopedThrottle(ScopedRateThrottle):
    """A per-person limit that only counts writes (POST, PUT, DELETE). Reading is never limited by it.

    Used for votes, comments and follows. It needs `throttle_scope` on the view and a rate in settings.
    """

    def allow_request(self, request, view):
        if request.method in ("GET", "HEAD", "OPTIONS"):
            return True
        return super().allow_request(request, view)
