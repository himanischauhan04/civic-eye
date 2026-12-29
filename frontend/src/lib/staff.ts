import type { AdminStats, AdminUser, ModerationSummary, Paginated, ReportStatus, ReportSummary, Role } from '../types'
import { api } from './api'

export interface QueueQuery {
  page?: number
  search?: string
  category?: string
  status?: ReportStatus | ''
  ordering?: 'created_at' | '-created_at'
}

function queryString(values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== '' && value !== 1) params.set(key, String(value))
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}

/** Moderators and admins only (Django checks this; the screen only hides the links). */
export const moderationApi = {
  /** Every report, including rejected ones. Oldest first unless you ask otherwise. */
  queue: (q: QueueQuery) =>
    api.get<Paginated<ReportSummary>>(
      `/api/moderation/reports/${queryString({ page: q.page, search: q.search, category: q.category, status: q.status, ordering: q.ordering })}`,
    ),
  summary: () => api.get<ModerationSummary>('/api/moderation/summary/'),
}

export interface UserQuery {
  page?: number
  search?: string
  role?: Role | ''
}

/** Admins only. */
export const adminApi = {
  stats: (days: number) => api.get<AdminStats>(`/api/admin/stats/?days=${days}`),
  users: (q: UserQuery) =>
    api.get<Paginated<AdminUser>>(`/api/admin/users/${queryString({ page: q.page, search: q.search, role: q.role })}`),
  setRole: (id: number, role: Role) => api.patch<AdminUser>(`/api/admin/users/${id}/`, { role }),
}
