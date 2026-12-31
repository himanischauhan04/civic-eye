from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    """The logged-in user's own profile. Only display_name can be changed."""

    class Meta:
        model = User
        fields = ["id", "email", "display_name", "role", "date_joined"]
        read_only_fields = ["id", "email", "role", "date_joined"]

    def validate_display_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("This field may not be blank.")
        return value


class RegisterSerializer(serializers.ModelSerializer):
    # Declared by hand so the automatic "email must be unique" check is not added: validate_email below decides
    # (an unverified, abandoned sign-up may be repeated).
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, style={"input_type": "password"})

    class Meta:
        model = User
        # "role" is deliberately not accepted: nobody can make themselves a moderator by registering.
        fields = ["email", "display_name", "password"]

    def validate_email(self, value):
        value = value.strip().lower()
        # An address that signed up but never verified is not taken: signing up again replaces that attempt.
        if User.objects.filter(email__iexact=value, email_verified=True).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return value

    def validate_display_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("This field may not be blank.")
        return value

    def validate(self, attrs):
        # Passing a temporary user lets Django reject passwords too similar to the email or name.
        candidate = User(email=attrs.get("email", ""), display_name=attrs.get("display_name", ""))
        try:
            validate_password(attrs["password"], user=candidate)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": list(exc.messages)}) from exc
        return attrs

    def create(self, validated_data):
        # Public sign-up starts unverified. If the same address already tried and never verified, reuse that row
        # (new name and password), so nobody is locked out of their own address by an unfinished sign-up.
        pending = User.objects.filter(email__iexact=validated_data["email"], email_verified=False).first()
        if pending:
            pending.display_name = validated_data["display_name"]
            pending.set_password(validated_data["password"])
            pending.save()
            return pending
        return User.objects.create_user(**validated_data, email_verified=False)


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, style={"input_type": "password"})


class PublicUserSerializer(serializers.ModelSerializer):
    """What other people may see about a user. Never contains the email address."""

    class Meta:
        model = User
        fields = ["id", "display_name"]


class EmailOnlySerializer(serializers.Serializer):
    email = serializers.EmailField()


class VerifyEmailSerializer(serializers.Serializer):
    email = serializers.EmailField()
    code = serializers.RegexField(r"^\d{6}$", error_messages={"invalid": "Enter the 6-digit code."})


class ResetPasswordSerializer(VerifyEmailSerializer):
    new_password = serializers.CharField(write_only=True, style={"input_type": "password"})
