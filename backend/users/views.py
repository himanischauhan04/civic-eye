from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.middleware.csrf import CsrfViewMiddleware
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import generics, status
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

from .codes import CodeCooldown, EmailSendFailed, check_code, issue_code
from .models import EmailCode
from .serializers import (
    EmailOnlySerializer,
    LoginSerializer,
    RegisterSerializer,
    ResetPasswordSerializer,
    UserSerializer,
    VerifyEmailSerializer,
)
from .services import clear_refresh_cookie, issue_tokens, set_refresh_cookie
from .throttles import AuthRateThrottle, CodeRequestThrottle, RefreshRateThrottle

User = get_user_model()
BAD_CODE = {"detail": "That code is wrong or has expired. Ask for a new one."}


def enforce_csrf(request):
    """DRF views skip Django's CSRF check, but cookie-based endpoints need it. Run it by hand."""
    check = CsrfViewMiddleware(lambda r: None)
    check.process_request(request)
    reason = check.process_view(request, None, (), {})
    if reason:
        raise PermissionDenied(f"CSRF check failed: {reason}")


def auth_response(user, status_code=status.HTTP_200_OK):
    refresh, access = issue_tokens(user)
    response = Response({"access": access, "user": UserSerializer(user).data}, status=status_code)
    set_refresh_cookie(response, refresh)
    return response


def send_code(user, purpose):
    """Send a code. Returns an error Response, or None when it went out."""
    try:
        issue_code(user, purpose)
    except CodeCooldown as exc:
        return Response(
            {
                "detail": f"Please wait {exc.retry_after} seconds before asking for another code.",
                "retry_after": exc.retry_after,
            },
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )
    except EmailSendFailed:
        return Response(
            {"detail": "We could not send the email right now. Please try again in a minute."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return None


def find_user(email):
    return User.objects.filter(email__iexact=email.strip()).first()


class CsrfView(APIView):
    """GET sets the csrftoken cookie, which the frontend echoes in the X-CSRFToken header."""

    authentication_classes = []
    permission_classes = [AllowAny]

    @method_decorator(ensure_csrf_cookie)
    def get(self, request):
        return Response(status=status.HTTP_204_NO_CONTENT)


class RegisterView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle, CodeRequestThrottle]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        failure = send_code(user, EmailCode.Purpose.SIGNUP)
        if failure:
            return failure
        # No login yet: the account stays locked until the emailed code is entered (VerifyEmailView).
        return Response(
            {"email": user.email, "detail": "We sent a 6-digit code to your email."}, status=status.HTTP_201_CREATED
        )


class LoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = authenticate(
            request,
            username=serializer.validated_data["email"],
            password=serializer.validated_data["password"],
        )
        if user is None:
            # Same message for "no such user" and "wrong password", so attackers learn nothing.
            return Response({"detail": "Invalid email or password."}, status=status.HTTP_401_UNAUTHORIZED)
        if not user.email_verified:
            # Only someone who knows the right password sees this, so it does not reveal who has an account.
            return Response(
                {
                    "detail": "Verify your email address before logging in.",
                    "code": "email_not_verified",
                    "email": user.email,
                },
                status=status.HTTP_403_FORBIDDEN,
            )
        return auth_response(user)


class RefreshView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [RefreshRateThrottle]

    def post(self, request):
        enforce_csrf(request)
        token = request.COOKIES.get(settings.REFRESH_COOKIE_NAME)
        if not token:
            return Response({"detail": "Refresh token missing."}, status=status.HTTP_401_UNAUTHORIZED)
        serializer = TokenRefreshSerializer(data={"refresh": token})
        try:
            serializer.is_valid(raise_exception=True)
        except (TokenError, InvalidToken, AuthenticationFailed):  # AuthenticationFailed = inactive user
            response = Response({"detail": "Refresh token invalid or expired."}, status=status.HTTP_401_UNAUTHORIZED)
            clear_refresh_cookie(response)  # stop the browser from retrying a dead token
            return response
        response = Response({"access": serializer.validated_data["access"]})
        set_refresh_cookie(response, serializer.validated_data["refresh"])
        return response


class LogoutView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [RefreshRateThrottle]

    def post(self, request):
        enforce_csrf(request)
        token = request.COOKIES.get(settings.REFRESH_COOKIE_NAME)
        if token:
            try:
                RefreshToken(token).blacklist()
            except TokenError:
                pass  # already expired or blacklisted: the goal (logged out) is met anyway
        response = Response(status=status.HTTP_204_NO_CONTENT)
        clear_refresh_cookie(response)
        return response


class MeView(generics.RetrieveUpdateAPIView):
    serializer_class = UserSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ["get", "patch", "head", "options"]

    def get_object(self):
        return self.request.user


class VerifyEmailView(APIView):
    """Enter the sign-up code: the account is unlocked and the person is logged in."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        serializer = VerifyEmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = find_user(serializer.validated_data["email"])
        # Unknown address, already verified, wrong or expired code: one and the same answer.
        if user is None or user.email_verified or not user.is_active:
            return Response(BAD_CODE, status=status.HTTP_400_BAD_REQUEST)
        if not check_code(user, EmailCode.Purpose.SIGNUP, serializer.validated_data["code"]):
            return Response(BAD_CODE, status=status.HTTP_400_BAD_REQUEST)
        user.email_verified = True
        user.save(update_fields=["email_verified"])
        return auth_response(user)


class ResendCodeView(APIView):
    """Send a new sign-up code. Always answers the same, so it cannot be used to find out who has an account."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle, CodeRequestThrottle]

    def post(self, request):
        serializer = EmailOnlySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = find_user(serializer.validated_data["email"])
        if user and not user.email_verified and user.is_active:
            try:
                issue_code(user, EmailCode.Purpose.SIGNUP)
            except (CodeCooldown, EmailSendFailed):
                pass  # the screen has its own 60 s timer; do not reveal anything either way
        return Response({"detail": "If that address is waiting for verification, we sent a new code."})


class ForgotPasswordView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle, CodeRequestThrottle]

    def post(self, request):
        serializer = EmailOnlySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = find_user(serializer.validated_data["email"])
        if user and user.email_verified and user.is_active:
            try:
                issue_code(user, EmailCode.Purpose.RESET)
            except (CodeCooldown, EmailSendFailed):
                pass
        return Response({"detail": "If that email has an account, we sent a 6-digit code."})


class ResetPasswordView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        serializer = ResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = find_user(data["email"])
        if user is None or not user.email_verified or not user.is_active:
            return Response(BAD_CODE, status=status.HTTP_400_BAD_REQUEST)
        # Look at the code first without spending it: a weak password must not burn a good code.
        if not check_code(user, EmailCode.Purpose.RESET, data["code"], consume=False):
            return Response(BAD_CODE, status=status.HTTP_400_BAD_REQUEST)
        try:
            validate_password(data["new_password"], user=user)
        except DjangoValidationError as exc:
            return Response({"new_password": list(exc.messages)}, status=status.HTTP_400_BAD_REQUEST)
        check_code(user, EmailCode.Purpose.RESET, data["code"])  # now spend it
        user.set_password(data["new_password"])
        user.save(update_fields=["password"])
        # Everyone logged in with the old password (maybe a thief) is logged out.
        for token in OutstandingToken.objects.filter(user=user):
            BlacklistedToken.objects.get_or_create(token=token)
        return Response({"detail": "Your password was changed. Log in with the new password."})
