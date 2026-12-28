from rest_framework.throttling import AnonRateThrottle


class MapRateThrottle(AnonRateThrottle):
    scope = "map"
