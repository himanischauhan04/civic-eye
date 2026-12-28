import math

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from users.serializers import PublicUserSerializer

from . import policies
from .images import process_image
from .models import Category, Report, ReportImage, StatusHistory


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name", "slug", "icon"]


class ReportImageSerializer(serializers.ModelSerializer):
    url = serializers.ImageField(source="image", read_only=True)  # absolute URL, built from the request

    class Meta:
        model = ReportImage
        fields = ["id", "url", "position"]


class StatusHistorySerializer(serializers.ModelSerializer):
    changed_by = PublicUserSerializer(read_only=True)

    class Meta:
        model = StatusHistory
        fields = ["old_status", "new_status", "changed_by", "note", "changed_at"]


class ReportListSerializer(serializers.ModelSerializer):
    category = CategorySerializer(read_only=True)
    reporter = PublicUserSerializer(read_only=True)
    latitude = serializers.SerializerMethodField()
    longitude = serializers.SerializerMethodField()
    thumbnail = serializers.SerializerMethodField()

    class Meta:
        model = Report
        fields = [
            "id", "title", "category", "status", "latitude", "longitude",
            "address", "thumbnail", "reporter", "created_at",
        ]  # fmt: skip

    def get_latitude(self, report):
        return report.latitude

    def get_longitude(self, report):
        return report.longitude

    def get_thumbnail(self, report):
        images = list(report.images.all())  # uses the prefetched rows: no extra query
        if not images:
            return None
        url = images[0].image.url
        request = self.context.get("request")
        return request.build_absolute_uri(url) if request else url


class ReportDetailSerializer(ReportListSerializer):
    images = ReportImageSerializer(many=True, read_only=True)
    history = StatusHistorySerializer(many=True, read_only=True)
    permissions = serializers.SerializerMethodField()

    class Meta(ReportListSerializer.Meta):
        fields = [
            *ReportListSerializer.Meta.fields,
            "description",
            "images",
            "updated_at",
            "resolved_at",
            "history",
            "permissions",
        ]

    def get_permissions(self, report):
        return policies.permissions_for(report, self.context["request"].user)


def _finite(value):
    if not math.isfinite(value):
        raise serializers.ValidationError("A valid number is required.")
    return value


class ReportCreateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=120)
    description = serializers.CharField(min_length=10, max_length=2000)
    category = serializers.SlugRelatedField(slug_field="slug", queryset=Category.objects.filter(is_active=True))
    latitude = serializers.FloatField(min_value=-90, max_value=90, validators=[_finite])
    longitude = serializers.FloatField(min_value=-180, max_value=180, validators=[_finite])
    address = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    images = serializers.ListField(
        child=serializers.FileField(),
        min_length=1,
        max_length=settings.MAX_IMAGES_PER_REPORT,
        allow_empty=False,
        error_messages={
            "min_length": "At least 1 image is required.",
            "max_length": f"At most {settings.MAX_IMAGES_PER_REPORT} images.",
            "required": "At least 1 image is required.",
            "empty": "At least 1 image is required.",
            "not_a_list": "Send the photos as several `images` fields.",
        },
    )

    def validate_images(self, uploads):
        processed, problems = [], []
        for upload in uploads:
            try:
                processed.append(process_image(upload))
            except DjangoValidationError as exc:
                problems.extend(exc.messages)
        if problems:
            raise serializers.ValidationError(problems)
        return processed

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("This field may not be blank.")
        return value

    def validate_description(self, value):
        value = value.strip()
        if len(value) < 10:
            raise serializers.ValidationError("Ensure this field has at least 10 characters.")
        return value


class ReportUpdateSerializer(serializers.Serializer):
    """PATCH: text fields only. Location, photos and status can never be changed this way."""

    EDITABLE = {"title", "description", "category", "address"}

    title = serializers.CharField(max_length=120, required=False)
    description = serializers.CharField(min_length=10, max_length=2000, required=False)
    category = serializers.SlugRelatedField(
        slug_field="slug", queryset=Category.objects.filter(is_active=True), required=False
    )
    address = serializers.CharField(max_length=255, required=False, allow_blank=True)

    def validate(self, attrs):
        forbidden = set(self.initial_data) - self.EDITABLE
        if forbidden:
            raise serializers.ValidationError({name: ["This field cannot be edited."] for name in sorted(forbidden)})
        for name in ("title", "description"):
            if name in attrs:
                attrs[name] = attrs[name].strip()
                if not attrs[name]:
                    raise serializers.ValidationError({name: ["This field may not be blank."]})
        return attrs
