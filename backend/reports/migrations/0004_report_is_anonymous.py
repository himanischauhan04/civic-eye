from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("reports", "0003_community")]

    operations = [
        migrations.AddField(model_name="report", name="is_anonymous", field=models.BooleanField(default=False)),
    ]
