from django.db import migrations

CATEGORIES = [
    # (name, slug, icon)
    ("Pothole", "pothole", "construction"),
    ("Garbage", "garbage", "trash-2"),
    ("Water leakage", "water-leakage", "droplets"),
    ("Broken streetlight", "broken-streetlight", "lightbulb"),
    ("Road damage", "road-damage", "triangle-alert"),
    ("Waterlogging", "waterlogging", "waves"),
    ("Other", "other", "ellipsis"),
]


def add_categories(apps, schema_editor):
    Category = apps.get_model("reports", "Category")
    for order, (name, slug, icon) in enumerate(CATEGORIES, start=1):
        Category.objects.get_or_create(slug=slug, defaults={"name": name, "icon": icon, "sort_order": order})


def remove_categories(apps, schema_editor):
    Category = apps.get_model("reports", "Category")
    Category.objects.filter(slug__in=[slug for _, slug, _ in CATEGORIES], reports__isnull=True).delete()


class Migration(migrations.Migration):
    dependencies = [("reports", "0001_initial")]
    operations = [migrations.RunPython(add_categories, remove_categories)]
