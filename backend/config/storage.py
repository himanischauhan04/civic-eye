"""Photo storage on Cloudinary, so uploads survive a redeploy (a server's own disk is wiped each time).

Django talks to storage through a small interface (save, delete, url). The rest of the app only uses that
interface, so switching from the local disk to the cloud needed no change in the report code.
"""

import os

import cloudinary
import cloudinary.uploader
import cloudinary.utils
from django.core.files.storage import Storage
from django.utils.deconstruct import deconstructible


def _split(name: str) -> tuple[str, str]:
    """'reports/2026/abc.jpg' -> ('reports/2026/abc', 'jpg'). Cloudinary keeps the format apart from the id."""
    root, extension = os.path.splitext(name)
    return root, extension.lstrip(".").lower()


@deconstructible
class CloudinaryStorage(Storage):
    """Reads its credentials from the CLOUDINARY_URL environment variable (cloudinary://key:secret@cloud)."""

    def _save(self, name, content):
        public_id, _ = _split(name)
        content.seek(0)
        # Names are random and unique already, so never let Cloudinary rename or overwrite anything.
        cloudinary.uploader.upload(
            content,
            public_id=public_id,
            resource_type="image",
            overwrite=False,
            unique_filename=False,
            use_filename=False,
        )
        return name

    def exists(self, name):
        # Our file names are random, so a clash is practically impossible; this avoids a network call per upload.
        return False

    def delete(self, name):
        public_id, _ = _split(name)
        cloudinary.uploader.destroy(public_id, resource_type="image", invalidate=True)

    def url(self, name):
        public_id, extension = _split(name)
        url, _options = cloudinary.utils.cloudinary_url(
            public_id, secure=True, resource_type="image", type="upload", format=extension or None
        )
        return url

    def _open(self, name, mode="rb"):
        raise NotImplementedError("Photos are read by the browser straight from Cloudinary, never through Django.")

    def size(self, name):
        raise NotImplementedError("Cloudinary photos are not measured through Django.")
