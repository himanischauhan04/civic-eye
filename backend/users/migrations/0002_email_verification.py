import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("users", "0001_initial")]

    operations = [
        # Everyone who exists today is marked verified (default=True fills the existing rows) ...
        migrations.AddField(model_name="user", name="email_verified", field=models.BooleanField(default=True)),
        # ... and from now on new rows start unverified.
        migrations.AlterField(model_name="user", name="email_verified", field=models.BooleanField(default=False)),
        migrations.CreateModel(
            name="EmailCode",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                (
                    "purpose",
                    models.CharField(
                        choices=[("SIGNUP", "Verify email"), ("RESET", "Reset password")], max_length=10
                    ),
                ),
                ("code_hash", models.CharField(max_length=64)),
                ("created_at", models.DateTimeField(default=django.utils.timezone.now)),
                ("expires_at", models.DateTimeField()),
                ("attempts", models.PositiveSmallIntegerField(default=0)),
                ("used_at", models.DateTimeField(blank=True, null=True)),
                (
                    "user",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="email_codes",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={"indexes": [models.Index(fields=["user", "purpose", "created_at"], name="users_email_user_id_13bf46_idx")]},
        ),
    ]
