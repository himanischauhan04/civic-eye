import math

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from users.serializers import PublicUserSerializer

from . import policies, workflow
from .images import process_image
from .models import Category, Comment, ProofImage, Report, ReportImage, Status, StatusHistory, Vote, VoteKind

ANONYMOUS_USER = {"id": None, "display_name": "Anonymous"}


def public_person(person, report, request):
    """The one place that decides whether a person's identity may be shown in connection with a report."""
    if person is None:
        return None
    viewer = getattr(request, "user", None)
    hidden = report.is_anonymous and person.pk == report.reporter_id
    allowed = bool(viewer and viewer.is_authenticated) and (
        viewer.pk == report.reporter_id or viewer.is_moderator or viewer.is_staff
    )
    return dict(ANONYMOUS_USER) if hidden and not allowed else PublicUserSerializer(person).data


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
    changed_by = serializers.SerializerMethodField()

    class Meta:
        model = StatusHistory
        fields = ["old_status", "new_status", "changed_by", "note", "changed_at"]

    def get_changed_by(self, entry):
        return public_person(entry.changed_by, entry.report, self.context.get("request"))


class ReportListSerializer(serializers.ModelSerializer):
    category = CategorySerializer(read_only=True)
    reporter = serializers.SerializerMethodField()
    latitude = serializers.SerializerMethodField()
    longitude = serializers.SerializerMethodField()
    thumbnail = serializers.SerializerMethodField()
    vote_counts = serializers.SerializerMethodField()
    comments_count = serializers.IntegerField(source="comments_visible", read_only=True)

    class Meta:
        model = Report
        fields = [
            "id", "title", "category", "status", "latitude", "longitude",
            "address", "thumbnail", "reporter", "is_anonymous", "created_at", "vote_counts",
            "comments_count",
        ]  # fmt: skip

    def get_reporter(self, report):
        return public_person(report.reporter, report, self.context.get("request"))

    def get_vote_counts(self, report):
        # Filled in by selectors.base_queryset(): the numbers come from the same query as the report itself.
        return {
            VoteKind.STILL_EXISTS: report.votes_still_exists,
            VoteKind.ALREADY_FIXED: report.votes_already_fixed,
            VoteKind.INCORRECT: report.votes_incorrect,
        }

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
    community = serializers.SerializerMethodField()

    class Meta(ReportListSerializer.Meta):
        fields = [
            *ReportListSerializer.Meta.fields,
            "description",
            "images",
            "updated_at",
            "resolved_at",
            "history",
            "permissions",
            "community",
        ]

    def get_community(self, report):
        """What THIS person can do with votes, comments and follows, plus their own vote."""
        user = self.context["request"].user
        my_vote = None
        is_following = False
        if user.is_authenticated:
            vote = Vote.objects.filter(report=report, user=user).prefetch_related("images").first()
            my_vote = VoteSerializer(vote, context=self.context).data if vote else None
            is_following = report.follows.filter(user=user).exists()
        return {
            "can_vote": policies.can_vote(report, user),
            "can_comment": policies.can_comment(report, user),
            "can_follow": policies.can_follow(report, user),
            "my_vote": my_vote,
            "is_following": is_following,
            "followers_count": report.follows.count(),
        }

    def get_permissions(self, report):
        return policies.permissions_for(report, self.context["request"].user)


def _finite(value):
    if not math.isfinite(value):
        raise serializers.ValidationError("A valid number is required.")
    return value


def _process_uploads(uploads):
    """Checks every upload for real. If any is bad, the whole request is refused and says why for each."""
    processed, problems = [], []
    for upload in uploads:
        try:
            processed.append(process_image(upload))
        except DjangoValidationError as exc:
            problems.extend(exc.messages)
    if problems:
        raise serializers.ValidationError(problems)
    return processed


class ReportImagesAddSerializer(serializers.Serializer):
    """The body of POST /api/reports/{id}/images/. The 'how many fit' rule is in the service, which knows the report."""

    images = serializers.ListField(
        child=serializers.FileField(),
        min_length=1,
        max_length=settings.MAX_IMAGES_PER_REPORT,
        allow_empty=False,
        error_messages={
            "min_length": "Send at least 1 image.",
            "max_length": f"At most {settings.MAX_IMAGES_PER_REPORT} images at a time.",
            "required": "Send at least 1 image.",
            "empty": "Send at least 1 image.",
            "not_a_list": "Send the photos as several `images` fields.",
        },
    )

    def validate_images(self, uploads):
        return _process_uploads(uploads)


class StatusChangeSerializer(serializers.Serializer):
    """The body of POST /api/reports/{id}/status/. Which moves are allowed is decided in the service."""

    status = serializers.ChoiceField(choices=Status.choices)
    note = serializers.CharField(max_length=workflow.MAX_NOTE_LENGTH, required=False, allow_blank=True, default="")


class ReportCreateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=120)
    description = serializers.CharField(min_length=10, max_length=2000)
    category = serializers.SlugRelatedField(slug_field="slug", queryset=Category.objects.filter(is_active=True))
    latitude = serializers.FloatField(min_value=-90, max_value=90, validators=[_finite])
    longitude = serializers.FloatField(min_value=-180, max_value=180, validators=[_finite])
    address = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    is_anonymous = serializers.BooleanField(required=False, default=False)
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
        return _process_uploads(uploads)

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


class MapMarkerSerializer(serializers.ModelSerializer):
    latitude = serializers.SerializerMethodField()
    longitude = serializers.SerializerMethodField()
    category = serializers.SlugRelatedField(slug_field="slug", read_only=True)

    class Meta:
        model = Report
        fields = ["id", "title", "latitude", "longitude", "category", "status"]

    def get_latitude(self, report):
        return report.latitude

    def get_longitude(self, report):
        return report.longitude


class NearbyReportSerializer(ReportListSerializer):
    distance_m = serializers.SerializerMethodField()

    class Meta(ReportListSerializer.Meta):
        fields = [*ReportListSerializer.Meta.fields, "distance_m"]

    def get_distance_m(self, report):
        return round(report.distance.m)


class BBoxQuerySerializer(serializers.Serializer):
    bbox = serializers.CharField()

    def validate_bbox(self, value):
        try:
            numbers = [float(part) for part in value.split(",")]
        except ValueError:
            numbers = []
        if len(numbers) != 4 or not all(math.isfinite(n) for n in numbers):
            raise serializers.ValidationError("Use bbox=minLng,minLat,maxLng,maxLat (four numbers).")
        min_lng, min_lat, max_lng, max_lat = numbers
        if not (-180 <= min_lng <= 180 and -180 <= max_lng <= 180):
            raise serializers.ValidationError("Longitudes must be between -180 and 180.")
        if not (-90 <= min_lat <= 90 and -90 <= max_lat <= 90):
            raise serializers.ValidationError("Latitudes must be between -90 and 90.")
        if min_lng >= max_lng or min_lat >= max_lat:
            raise serializers.ValidationError("The minimum must be smaller than the maximum.")
        return (min_lng, min_lat, max_lng, max_lat)


class NearbyQuerySerializer(serializers.Serializer):
    MAX_RADIUS_M = 20000

    lat = serializers.FloatField(min_value=-90, max_value=90, validators=[_finite])
    lng = serializers.FloatField(min_value=-180, max_value=180, validators=[_finite])
    radius = serializers.FloatField(
        required=False, default=1000, min_value=1, max_value=MAX_RADIUS_M, validators=[_finite]
    )


# ---------- community (Step 8) ----------


class ProofImageSerializer(serializers.ModelSerializer):
    url = serializers.ImageField(source="image", read_only=True)

    class Meta:
        model = ProofImage
        fields = ["id", "url", "position"]


class VoteSerializer(serializers.ModelSerializer):
    user = PublicUserSerializer(read_only=True)
    images = ProofImageSerializer(many=True, read_only=True)

    class Meta:
        model = Vote
        fields = ["id", "kind", "user", "images", "created_at", "updated_at"]


def _optional_photos():
    return serializers.ListField(
        child=serializers.FileField(),
        required=False,
        max_length=settings.MAX_PROOF_IMAGES,
        error_messages={
            "max_length": f"At most {settings.MAX_PROOF_IMAGES} photos.",
            "not_a_list": "Send the photos as several `images` fields.",
        },
    )


class VoteInputSerializer(serializers.Serializer):
    """The body of PUT /api/reports/{id}/vote/. Photos are optional."""

    kind = serializers.ChoiceField(choices=VoteKind.choices)
    images = _optional_photos()

    def validate_images(self, uploads):
        return _process_uploads(uploads)


class CommentInputSerializer(serializers.Serializer):
    body = serializers.CharField(max_length=settings.MAX_COMMENT_LENGTH, trim_whitespace=True)
    images = _optional_photos()

    def validate_images(self, uploads):
        return _process_uploads(uploads)


class CommentSerializer(serializers.ModelSerializer):
    """A hidden comment shows only a placeholder flag to everyone except moderators and admins."""

    author = serializers.SerializerMethodField()
    body = serializers.SerializerMethodField()
    images = serializers.SerializerMethodField()
    hidden_by = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()

    class Meta:
        model = Comment
        fields = ["id", "author", "body", "is_hidden", "hidden_at", "hidden_by", "images", "created_at", "permissions"]

    def _staff(self):
        return policies.can_hide_comment(self.context["request"].user)

    def get_author(self, comment):
        # Otherwise the reporter's own comments would give an anonymous report away.
        return public_person(comment.author, comment.report, self.context.get("request"))

    def get_body(self, comment):
        return "" if comment.is_hidden and not self._staff() else comment.body

    def get_images(self, comment):
        if comment.is_hidden and not self._staff():
            return []
        return ProofImageSerializer(comment.images.all(), many=True, context=self.context).data

    def get_hidden_by(self, comment):
        if not (comment.is_hidden and self._staff()) or comment.hidden_by is None:
            return None
        return PublicUserSerializer(comment.hidden_by).data

    def to_representation(self, comment):
        data = super().to_representation(comment)
        if not self._staff():
            data.pop("hidden_at", None)
            data["hidden_at"] = None
        return data

    def get_permissions(self, comment):
        user = self.context["request"].user
        return {
            "can_delete": policies.can_delete_comment(comment, user),
            "can_hide": policies.can_hide_comment(user) and not comment.is_hidden,
            "can_unhide": policies.can_hide_comment(user) and comment.is_hidden,
        }
