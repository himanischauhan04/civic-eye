import type { CommentItem, Paginated, Vote, VoteKind } from '../types'
import { api } from './api'

function formWith(fields: Record<string, string>, files: File[]): FormData {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  files.forEach((file) => form.append('images', file))
  return form
}

export interface FollowState {
  is_following: boolean
  followers_count: number
}

/** Votes, evidence photos, comments and follows. See docs/API_CONTRACT.md (Step 8). */
export const communityApi = {
  /** Sets or changes MY vote. Photos are added; a different verdict drops the old photos (server rule). */
  vote: (reportId: number, kind: VoteKind, files: File[] = []) =>
    api.put<Vote>(`/api/reports/${reportId}/vote/`, formWith({ kind }, files)),
  withdrawVote: (reportId: number) => api.delete(`/api/reports/${reportId}/vote/`),
  evidence: (reportId: number, page = 1) =>
    api.get<Paginated<Vote>>(`/api/reports/${reportId}/evidence/${page > 1 ? `?page=${page}` : ''}`),

  comments: (reportId: number, page = 1) =>
    api.get<Paginated<CommentItem>>(`/api/reports/${reportId}/comments/${page > 1 ? `?page=${page}` : ''}`),
  addComment: (reportId: number, body: string, files: File[] = []) =>
    api.post<CommentItem>(`/api/reports/${reportId}/comments/`, formWith({ body }, files)),
  deleteComment: (commentId: number) => api.delete(`/api/comments/${commentId}/`),
  hideComment: (commentId: number) => api.post<CommentItem>(`/api/comments/${commentId}/hide/`),
  unhideComment: (commentId: number) => api.post<CommentItem>(`/api/comments/${commentId}/unhide/`),

  follow: (reportId: number) => api.put<FollowState>(`/api/reports/${reportId}/follow/`),
  unfollow: (reportId: number) => api.delete<FollowState>(`/api/reports/${reportId}/follow/`),
}
