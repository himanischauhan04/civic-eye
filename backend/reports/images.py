"""Safe handling of uploaded photos.

We never store the bytes the user sent. We open the file as an image, check what it really is,
and save a brand-new file. Saving fresh pixels drops EXIF data (phone model, GPS position) and
anything hidden in the original file.
"""

from dataclasses import dataclass
from io import BytesIO

from django.conf import settings
from django.core.exceptions import ValidationError
from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_FORMATS = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp"}
MAX_PIXELS = 40_000_000  # refuse "decompression bombs": tiny files that unpack to gigantic images
MAX_SIDE = 2560  # longest edge after resizing


@dataclass
class ProcessedImage:
    data: bytes
    extension: str


def process_image(upload) -> ProcessedImage:
    name = getattr(upload, "name", "image")
    if upload.size > settings.MAX_IMAGE_BYTES:
        raise ValidationError(f"{name}: the file is larger than {settings.MAX_IMAGE_BYTES // (1024 * 1024)} MB.")

    not_an_image = ValidationError(f"{name}: this is not a valid JPEG, PNG or WebP image.")
    try:
        upload.seek(0)
        with Image.open(upload) as probe:
            image_format = probe.format  # decided by the file's CONTENT, not its name or declared type
            width, height = probe.size
            if image_format not in ALLOWED_FORMATS:
                raise not_an_image
            if width * height > MAX_PIXELS:
                raise ValidationError(f"{name}: the image has too many pixels. Use a smaller photo.")
            probe.verify()

        upload.seek(0)
        with Image.open(upload) as opened:
            image = ImageOps.exif_transpose(opened)  # apply the phone's rotation, then forget the EXIF
            image.load()
    except ValidationError:
        raise
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError, Image.DecompressionBombError) as exc:
        raise not_an_image from exc

    image.thumbnail((MAX_SIDE, MAX_SIDE))
    output = BytesIO()
    if image_format == "JPEG":
        image.convert("RGB").save(output, "JPEG", quality=85, optimize=True)
    elif image_format == "PNG":
        if image.mode not in ("RGB", "RGBA", "L", "LA"):
            image = image.convert("RGBA")
        image.save(output, "PNG", optimize=True)
    else:
        image.convert("RGBA" if image.has_transparency_data else "RGB").save(output, "WEBP", quality=85)
    return ProcessedImage(data=output.getvalue(), extension=ALLOWED_FORMATS[image_format])
