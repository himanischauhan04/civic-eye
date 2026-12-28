from io import BytesIO

import pytest
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from reports.images import MAX_SIDE, process_image
from tests.conftest import make_image


def exif_with_secrets():
    exif = Image.Exif()
    exif[271] = "SecretPhoneBrand"  # camera make
    gps = exif.get_ifd(0x8825)
    gps[1] = "N"
    gps[2] = (15.0, 29.0, 27.0)
    return exif


def test_exif_is_stripped_from_jpeg():
    upload = make_image(exif=exif_with_secrets())
    before = Image.open(BytesIO(upload.read()))
    assert before.getexif().get(271) == "SecretPhoneBrand"  # the test photo really has EXIF
    upload.seek(0)

    result = process_image(upload)

    after = Image.open(BytesIO(result.data))
    assert dict(after.getexif()) == {}
    assert b"SecretPhoneBrand" not in result.data
    assert result.extension == ".jpg"


@pytest.mark.parametrize(
    "fmt,ext,ctype",
    [("PNG", ".png", "image/png"), ("WEBP", ".webp", "image/webp"), ("JPEG", ".jpg", "image/jpeg")],
)
def test_allowed_formats_are_accepted(fmt, ext, ctype):
    result = process_image(make_image(fmt=fmt, name=f"x{ext}", content_type=ctype))
    assert result.extension == ext
    assert Image.open(BytesIO(result.data)).format == fmt


def test_format_comes_from_content_not_from_file_name():
    png_named_jpg = make_image(fmt="PNG", name="holiday.jpg", content_type="image/jpeg")
    assert process_image(png_named_jpg).extension == ".png"


def test_gif_is_rejected():
    with pytest.raises(ValidationError):
        process_image(make_image(fmt="GIF", name="a.gif", content_type="image/gif"))


def test_text_file_pretending_to_be_an_image_is_rejected():
    fake = SimpleUploadedFile("evil.jpg", b"<script>alert(1)</script>", content_type="image/jpeg")
    with pytest.raises(ValidationError):
        process_image(fake)


def test_truncated_image_is_rejected():
    good = make_image().read()
    broken = SimpleUploadedFile("cut.jpg", good[: len(good) // 2], content_type="image/jpeg")
    with pytest.raises(ValidationError):
        process_image(broken)


def test_file_over_5_mb_is_rejected():
    big = SimpleUploadedFile("big.jpg", b"0" * (5 * 1024 * 1024 + 1), content_type="image/jpeg")
    with pytest.raises(ValidationError, match="larger than 5 MB"):
        process_image(big)


def test_huge_dimensions_are_rejected(settings):
    # 8000 x 6000 = 48 million pixels, over the 40 million limit. A flat colour compresses to a tiny file.
    huge = make_image(size=(8000, 6000))
    with pytest.raises(ValidationError, match="too many pixels"):
        process_image(huge)


def test_large_photos_are_resized():
    result = process_image(make_image(size=(4000, 3000)))
    width, height = Image.open(BytesIO(result.data)).size
    assert max(width, height) == MAX_SIDE
