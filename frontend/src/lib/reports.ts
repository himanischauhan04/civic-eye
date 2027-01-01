import type {
  PublicStats,
  Category,
  MapExtent,
  MapResponse,
  NearbyReport,
  Paginated,
  ReportDetail,
  ReportStatus,
  ReportSummary,
} from '../types'
import { api } from './api'

export interface ReportQuery {
  page?: number
  search?: string
  category?: string
  status?: ReportStatus | ''
  ordering?: 'created_at' | '-created_at'
  mine?: boolean
  following?: boolean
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
  if (query.following) params.set('following', 'true')
  const text = params.toString()
  return text ? `?${text}` : ''
}

export interface MapFilters {
  category?: string
  status?: ReportStatus | ''
}

function filterParams(filters: MapFilters): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.category) params.set('category', filters.category)
  if (filters.status) params.set('status', filters.status)
  return params
}

export const reportsApi = {
  categories: () => api.get<Category[]>('/api/categories/'),
  stats: () => api.get<PublicStats>('/api/stats/'),
  list: (query: ReportQuery) => api.get<Paginated<ReportSummary>>(`/api/reports/${toQueryString(query)}`),
  get: (id: string | number) => api.get<ReportDetail>(`/api/reports/${id}/`),
  create: (form: FormData) => api.post<ReportDetail>('/api/reports/', form),
  update: (id: number, fields: { title?: string; description?: string; category?: string; address?: string }) =>
    api.patch<ReportDetail>(`/api/reports/${id}/`, fields),
  remove: (id: number) => api.delete(`/api/reports/${id}/`),
  /** Adds photos to a pending report. The answer is the whole updated report. */
  addImages: (id: number, files: File[]) => {
    const form = new FormData()
    files.forEach((file) => form.append('images', file))
    return api.post<ReportDetail>(`/api/reports/${id}/images/`, form)
  },
  /** Removes one photo (never the last). The answer is the whole updated report. */
  removeImage: (id: number, imageId: number) => api.delete<ReportDetail>(`/api/reports/${id}/images/${imageId}/`),
  /** Moves a report to the next status. Moderators and admins only. The answer is the whole updated report. */
  changeStatus: (id: number, status: ReportStatus, note: string) =>
    api.post<ReportDetail>(`/api/reports/${id}/status/`, { status, note }),
  /** Pins inside a box. `bbox` is "minLng,minLat,maxLng,maxLat" (longitude first, like PostGIS). */
  map: (bbox: string, filters: MapFilters = {}) => {
    const params = filterParams(filters)
    params.set('bbox', bbox)
    return api.get<MapResponse>(`/api/reports/map/?${params}`)
  },
  /** A box around where the newest reports are: where the map should open. */
  extent: (filters: MapFilters = {}) => {
    const query = filterParams(filters).toString()
    return api.get<MapExtent>(`/api/reports/map/extent/${query ? `?${query}` : ''}`)
  },
  /** Reports within `radius` metres of a point, nearest first. */
  nearby: (latitude: number, longitude: number, radius: number, filters: MapFilters = {}) => {
    const params = filterParams(filters)
    params.set('lat', String(latitude))
    params.set('lng', String(longitude))
    params.set('radius', String(radius))
    return api.get<Paginated<NearbyReport>>(`/api/reports/nearby/?${params}`)
  },
}
