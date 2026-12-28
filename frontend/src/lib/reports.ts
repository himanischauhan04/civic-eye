import type { Category, Paginated, ReportDetail, ReportStatus, ReportSummary } from '../types'
import { api } from './api'

export interface ReportQuery {
  page?: number
  search?: string
  category?: string
  status?: ReportStatus | ''
  ordering?: 'created_at' | '-created_at'
  mine?: boolean
}

/** Builds "?page=2&category=pothole", leaving out anything empty. */
export function toQueryString(query: ReportQuery): string {
  const params = new URLSearchParams()
  if (query.page && query.page > 1) params.set('page', String(query.page))
  if (query.search) params.set('search', query.search)
  if (query.category) params.set('category', query.category)
  if (query.status) params.set('status', query.status)
  if (query.ordering && query.ordering !== '-created_at') params.set('ordering', query.ordering)
  if (query.mine) params.set('mine', 'true')
  const text = params.toString()
  return text ? `?${text}` : ''
}

export const reportsApi = {
  categories: () => api.get<Category[]>('/api/categories/'),
  list: (query: ReportQuery) => api.get<Paginated<ReportSummary>>(`/api/reports/${toQueryString(query)}`),
  get: (id: string | number) => api.get<ReportDetail>(`/api/reports/${id}/`),
  create: (form: FormData) => api.post<ReportDetail>('/api/reports/', form),
  update: (id: number, fields: { title?: string; description?: string; category?: string; address?: string }) =>
    api.patch<ReportDetail>(`/api/reports/${id}/`, fields),
  remove: (id: number) => api.delete(`/api/reports/${id}/`),
}
