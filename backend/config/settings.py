"""Django settings for CivicEye. Secrets and per-machine values come from environment variables."""

import os
from datetime import timedelta
from pathlib import Path

from .dburl import database_from_url

BASE_DIR = Path(__file__).resolve().parent.parent


def env_bool(name, default):
    return env(name, str(default)).strip().lower() in ("1", "true", "yes", "on")


def env(name, default=None):
    value = os.environ.get(name, default)
    if value is None:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


SECRET_KEY = env("DJANGO_SECRET_KEY")
DEBUG = env_bool("DJANGO_DEBUG", False)
ALLOWED_HOSTS = [h.strip() for h in env("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",") if h.strip()]
# Render tells every service its own public host name; allow it without anyone having to type it.
if os.environ.get("RENDER_EXTERNAL_HOSTNAME"):
    ALLOWED_HOSTS.append(os.environ["RENDER_EXTERNAL_HOSTNAME"])

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.gis",
    "rest_framework",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    "django_filters",
    "users",
    "reports",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",  # serves the admin's CSS/JS in production
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# Hosted databases (Neon, Render) give one DATABASE_URL. Locally we keep using the separate POSTGRES_* values.
if os.environ.get("DATABASE_URL"):
    DATABASES = {"default": database_from_url(os.environ["DATABASE_URL"])}
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.contrib.gis.db.backends.postgis",
            "NAME": env("POSTGRES_DB"),
            "USER": env("POSTGRES_USER"),
            "PASSWORD": env("POSTGRES_PASSWORD"),
            "HOST": env("POSTGRES_HOST", "db"),
            "PORT": env("POSTGRES_PORT", "5432"),
        }
    }

AUTH_USER_MODEL = "users.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"

# Photos: on disk while developing, on Cloudinary when CLOUDINARY_URL is set (production).
STORAGES = {
    "default": {
        "BACKEND": "config.storage.CloudinaryStorage"
        if os.environ.get("CLOUDINARY_URL")
        else "django.core.files.storage.FileSystemStorage"
    },
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedStaticFilesStorage"},
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

CORS_ALLOWED_ORIGINS = [o.strip() for o in env("CORS_ALLOWED_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
CORS_ALLOW_CREDENTIALS = True

# The browser's Origin is the website's address (for example https://civiceye.vercel.app), not the API's.
CSRF_TRUSTED_ORIGINS = [
    o.strip() for o in env("CSRF_TRUSTED_ORIGINS", ",".join(CORS_ALLOWED_ORIGINS)).split(",") if o.strip()
]

# Email codes (sign-up verification and password reset)
EMAIL_CODE_TTL_MINUTES = 10
EMAIL_CODE_MAX_ATTEMPTS = 5  # wrong guesses before a code is dead (a 6-digit code is only safe with this limit)
EMAIL_CODE_RESEND_SECONDS = 60
EMAIL_CODE_MAX_PER_HOUR = 5  # per account and purpose

# Sending, in this order of preference:
#  1. BREVO_API_KEY set -> Brevo's HTTPS API (works on Render's free tier, which blocks SMTP ports 25/465/587)
#  2. EMAIL_HOST set    -> normal SMTP (fine on a paid host or your own computer)
#  3. neither           -> the email is printed in the server console (development)
BREVO_API_KEY = env("BREVO_API_KEY", "")
BREVO_API_URL = env("BREVO_API_URL", "https://api.brevo.com/v3/smtp/email")
if BREVO_API_KEY:
    EMAIL_BACKEND = "config.brevo_backend.BrevoEmailBackend"
    EMAIL_TIMEOUT = 10
elif os.environ.get("EMAIL_HOST"):
    EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    EMAIL_HOST = os.environ["EMAIL_HOST"]
    EMAIL_PORT = int(env("EMAIL_PORT", "587"))
    EMAIL_HOST_USER = env("EMAIL_HOST_USER", "")
    EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", "")
    EMAIL_USE_TLS = env_bool("EMAIL_USE_TLS", True)
    EMAIL_TIMEOUT = 10  # never let a slow mail server hang a request
else:
    EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", "CivicEye <noreply@localhost>")
# Where messages from the Contact & Support form are delivered. Empty = the form answers "not set up yet".
SUPPORT_EMAIL = env("SUPPORT_EMAIL", "")

# Photos
MAX_IMAGES_PER_REPORT = 5
MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_PROOF_IMAGES = 3  # on one vote or one comment
MAX_COMMENT_LENGTH = 1000
MAX_REPORTS_PER_DAY = 10

REST_FRAMEWORK = {
    "DEFAULT_PAGINATION_CLASS": "config.pagination.StandardPagination",
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework_simplejwt.authentication.JWTAuthentication"],
    # Secure by default: every endpoint needs a login unless it says otherwise.
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_THROTTLE_CLASSES": ["rest_framework.throttling.AnonRateThrottle"],
    # How many proxies sit between the internet and Django (Vercel, Render's load balancer...). The rate limiter
    # reads the visitor's address that many places from the END of X-Forwarded-For, which a visitor cannot fake.
    # 0 = no proxy (development). Wrong values either share one limit between everybody or let people dodge it.
    "NUM_PROXIES": int(env("NUM_PROXIES", "0")),
    "DEFAULT_THROTTLE_RATES": {
        "anon": "100/min",
        "auth": "10/min",  # register and login: slows password guessing
        "refresh": "60/min",
        "map": "300/min",  # map panning is chatty
        # Per logged-in person, writes only (see reports/throttles.py).
        "vote": "60/hour",
        "comment": "30/hour",
        "follow": "60/hour",
        "contact": "5/hour",  # the public contact form, per IP
        "code": "20/hour",  # asking for an email code (register, resend, forgot password), per IP
    },
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": False,
    "AUTH_HEADER_TYPES": ("Bearer",),
}

# The refresh token lives in an HttpOnly cookie that JavaScript cannot read.
REFRESH_COOKIE_NAME = "refresh_token"
REFRESH_COOKIE_PATH = "/api/auth/"
REFRESH_COOKIE_SAMESITE = "Lax"
REFRESH_COOKIE_SECURE = not DEBUG  # HTTPS only in production

# ---- Production security (only when DEBUG is off) ----
# Render's load balancer ends HTTPS and tells Django, in this header, which protocol the visitor used.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = env_bool("DJANGO_SSL_REDIRECT", not DEBUG)
SECURE_REDIRECT_EXEMPT = [r"^api/health/$"]  # the host's own health check speaks plain HTTP
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG
SECURE_HSTS_SECONDS = int(env("DJANGO_HSTS_SECONDS", "0" if DEBUG else "3600"))  # raise once HTTPS is proven
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
# Two advisory HSTS options left off on purpose: "include subdomains" would also bind onrender.com / vercel.app,
# which we do not own, and "preload" is permanent once browsers ship the list. Revisit with a custom domain.
SILENCED_SYSTEM_CHECKS = ["security.W005", "security.W021"]

# Shows the visitor's address as the rate limiter sees it on /api/health/. Only for the first deploy.
HEALTH_SHOW_NETWORK_INFO = env_bool("HEALTH_SHOW_NETWORK_INFO", False)

# Host logs are just the console.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": env("DJANGO_LOG_LEVEL", "INFO")},
}
