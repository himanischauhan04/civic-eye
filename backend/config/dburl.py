"""Turns a DATABASE_URL (what Neon and Render give you) into Django's DATABASES setting."""

from urllib.parse import parse_qs, unquote, urlsplit


def database_from_url(url: str) -> dict:
    """postgres://user:password@host:5432/dbname?sslmode=require  ->  a Django database dictionary.

    The URL contains the password, so it is never printed or logged here.
    """
    parts = urlsplit(url)
    if parts.scheme not in ("postgres", "postgresql", "postgis"):
        raise ValueError("DATABASE_URL must start with postgres:// or postgresql://")
    name = parts.path.lstrip("/")
    if not parts.hostname or not name:
        raise ValueError("DATABASE_URL needs a host and a database name")
    options = {key: values[-1] for key, values in parse_qs(parts.query).items() if key in ("sslmode",)}
    config = {
        "ENGINE": "django.contrib.gis.db.backends.postgis",
        "NAME": unquote(name),
        "USER": unquote(parts.username or ""),
        "PASSWORD": unquote(parts.password or ""),
        "HOST": parts.hostname,
        "PORT": str(parts.port or 5432),
    }
    if options:
        config["OPTIONS"] = options
    return config
