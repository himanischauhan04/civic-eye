from django.contrib import admin
from django.contrib.gis.admin import GISModelAdmin

from .models import Category, Comment, Follow, ProofImage, Report, ReportImage, StatusHistory, Vote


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
    list_display = ("id", "title", "category", "status", "reporter", "is_anonymous", "created_at")
    list_filter = ("status", "category")
    search_fields = ("title", "description", "reporter__email")
    # Status is read-only on purpose: changing it must also write a history row. That workflow arrives in Step 6.
    readonly_fields = ("status", "resolved_at", "created_at", "updated_at")
    inlines = [ReportImageInline, StatusHistoryInline]


class ProofImageInline(admin.TabularInline):
    extra = 0
    readonly_fields = ("image", "position", "uploaded_at")
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


class VoteProofInline(ProofImageInline):
    model = ProofImage
    fk_name = "vote"


class CommentProofInline(ProofImageInline):
    model = ProofImage
    fk_name = "comment"


@admin.register(Vote)
class VoteAdmin(admin.ModelAdmin):
    list_display = ("id", "report", "user", "kind", "updated_at")
    list_filter = ("kind",)
    readonly_fields = ("report", "user", "created_at", "updated_at")
    inlines = [VoteProofInline]


@admin.register(Comment)
class CommentAdmin(admin.ModelAdmin):
    # Hiding is done in the app (it records who hid it); the admin is for looking.
    list_display = ("id", "report", "author", "is_hidden", "created_at")
    list_filter = ("is_hidden",)
    search_fields = ("body", "author__email")
    readonly_fields = ("report", "author", "body", "is_hidden", "hidden_by", "hidden_at", "created_at")
    inlines = [CommentProofInline]


@admin.register(Follow)
class FollowAdmin(admin.ModelAdmin):
    list_display = ("id", "report", "user", "created_at")
    readonly_fields = ("report", "user", "created_at")
