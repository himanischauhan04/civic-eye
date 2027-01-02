"""Votes, evidence photos, comments and follows."""

from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from . import community_services as community
from . import selectors
from .models import Comment, Vote
from .serializers import CommentInputSerializer, CommentSerializer, VoteInputSerializer, VoteSerializer
from .throttles import WriteScopedThrottle


def visible_report_or_404(request, report_id):
    """404 (not 403) when the person may not see the report, so its existence is not revealed."""
    return get_object_or_404(selectors.visible_reports(request.user), pk=report_id)


class VoteView(APIView):
    """PUT = set or change MY vote (with optional proof photos). DELETE = withdraw it."""

    parser_classes = [MultiPartParser, FormParser, JSONParser]
    permission_classes = [IsAuthenticated]
    throttle_classes = [WriteScopedThrottle]
    throttle_scope = "vote"

    def put(self, request, report_id):
        report = visible_report_or_404(request, report_id)
        serializer = VoteInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        vote = community.set_vote(report, request.user, data["kind"], data.get("images", []))
        vote = Vote.objects.prefetch_related("images").select_related("user").get(pk=vote.pk)
        return Response(VoteSerializer(vote, context={"request": request}).data)

    def delete(self, request, report_id):
        report = visible_report_or_404(request, report_id)
        community.withdraw_vote(report, request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class EvidenceListView(generics.ListAPIView):
    """Votes that came with photos, newest first: the 'evidence' people have added to a report."""

    permission_classes = [AllowAny]
    serializer_class = VoteSerializer

    def get_queryset(self):
        report = visible_report_or_404(self.request, self.kwargs["report_id"])
        return (
            Vote.objects.filter(report=report, images__isnull=False)
            .distinct()
            .select_related("user")
            .prefetch_related("images")
        )


class CommentListCreateView(generics.ListCreateAPIView):
    """GET: the comments of a report, oldest first (anyone who can see the report). POST: add one."""

    parser_classes = [MultiPartParser, FormParser, JSONParser]
    throttle_classes = [WriteScopedThrottle]
    throttle_scope = "comment"
    serializer_class = CommentSerializer

    def get_permissions(self):
        return [AllowAny()] if self.request.method == "GET" else [IsAuthenticated()]

    def get_queryset(self):
        report = visible_report_or_404(self.request, self.kwargs["report_id"])
        comments = Comment.objects.filter(report=report).select_related("author", "hidden_by", "report")
        return comments.prefetch_related("images")

    def create(self, request, *args, **kwargs):
        report = visible_report_or_404(request, self.kwargs["report_id"])
        serializer = CommentInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        comment = community.add_comment(report, request.user, data["body"], data.get("images", []))
        comment = Comment.objects.select_related("author").prefetch_related("images").get(pk=comment.pk)
        return Response(CommentSerializer(comment, context={"request": request}).data, status=status.HTTP_201_CREATED)


def _visible_comment_or_404(request, comment_id):
    comment = get_object_or_404(Comment.objects.select_related("author", "report"), pk=comment_id)
    visible_report_or_404(request, comment.report_id)  # a comment on a report you cannot see does not exist for you
    return comment


class CommentDetailView(APIView):
    """DELETE: the author removes their own comment."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [WriteScopedThrottle]
    throttle_scope = "comment"

    def delete(self, request, comment_id):
        comment = _visible_comment_or_404(request, comment_id)
        community.delete_comment(comment, request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class CommentHideView(APIView):
    """POST /comments/{id}/hide/ and /comments/{id}/unhide/ (moderators and admins)."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [WriteScopedThrottle]
    throttle_scope = "comment"
    hidden = True

    def post(self, request, comment_id):
        comment = _visible_comment_or_404(request, comment_id)
        comment = community.set_comment_hidden(comment, request.user, self.hidden)
        comment = Comment.objects.select_related("author", "hidden_by").prefetch_related("images").get(pk=comment.pk)
        return Response(CommentSerializer(comment, context={"request": request}).data)


class FollowView(APIView):
    """PUT = follow, DELETE = unfollow. Both are safe to repeat."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [WriteScopedThrottle]
    throttle_scope = "follow"

    def _answer(self, report, user):
        return Response(
            {"is_following": report.follows.filter(user=user).exists(), "followers_count": report.follows.count()}
        )

    def put(self, request, report_id):
        report = visible_report_or_404(request, report_id)
        community.follow(report, request.user)
        return self._answer(report, request.user)

    def delete(self, request, report_id):
        report = visible_report_or_404(request, report_id)
        community.unfollow(report, request.user)
        return self._answer(report, request.user)
