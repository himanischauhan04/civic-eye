from rest_framework.throttling import AnonRateThrottle


class AuthRateThrottle(AnonRateThrottle):
    scope = "auth"


class RefreshRateThrottle(AnonRateThrottle):
    scope = "refresh"


class CodeRequestThrottle(AnonRateThrottle):
    scope = "code"
