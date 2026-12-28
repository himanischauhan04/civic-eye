from django.contrib import admin
from django.contrib.gis.admin import GISModelAdmin

from .models import Category, Report, ReportImage, StatusHistory


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "icon", "is_active", "sort_order")
    list_editable = ("is_active", "sort_order")
    prepopulated_fields = {"slug": ("name",)}


class ReportImageInline(admin.TabularInline):
    model = ReportImage
    extra = 0
    readonly_fields = ("image", "position", "uploaded_at")
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


class StatusHistoryInline(admin.TabularInline):
    """History is append-only, so it is read-only here."""

    model = StatusHistory
    extra = 0
    readonly_fields = ("old_status", "new_status", "changed_by", "note", "changed_at")
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Report)
class ReportAdmin(GISModelAdmin):
    list_display = ("id", "title", "category", "status", "reporter", "created_at")
    list_filter = ("status", "category")
    search_fields = ("title", "description", "reporter__email")
    # Status is read-only on purpose: changing it must also write a history row. That workflow arrives in Step 6.
    readonly_fields = ("status", "resolved_at", "created_at", "updated_at")
    inlines = [ReportImageInline, StatusHistoryInline]
