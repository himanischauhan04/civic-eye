from rest_framework.permissions import BasePermission


class IsModerator(BasePermission):
    """Moderators and admins (roles are cumulative)."""

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_moderator)


class IsAdmin(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_admin)
