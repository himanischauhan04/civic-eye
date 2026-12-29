// These mirror docs/API_CONTRACT.md. If the contract changes, change this file too.

export type Role = 'citizen' | 'moderator' | 'admin'

export interface User {
  id: number
  email: string
  display_name: string
  role: Role
  date_joined: string
}

export interface AuthResponse {
  access: string
  user: User
}

/** Higher number = more powerful. Roles are cumulative: an admin can do everything a moderator can. */
export const ROLE_RANK: Record<Role, number> = { citizen: 0, moderator: 1, admin: 2 }

export function hasRole(user: User | null, minimum: Role): boolean {
  return user !== null && ROLE_RANK[user.role] >= ROLE_RANK[minimum]
}

// ---- Reports (docs/API_CONTRACT.md, section 4) ----

export type ReportStatus = 'PENDING' | 'UNDER_REVIEW' | 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED' | 'REJECTED'

export const STATUS_LABELS: Record<ReportStatus, string> = {
  PENDING: 'Pending',
  UNDER_REVIEW: 'Under review',
  ACKNOWLEDGED: 'Acknowledged',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  REJECTED: 'Rejected',
}

export interface Category {
  id: number
  name: string
  slug: string
  icon: string
}

export interface PublicUser {
  id: number
  display_name: string
}

export interface ReportSummary {
  id: number
  title: string
  category: Category
  status: ReportStatus
  latitude: number
  longitude: number
  address: string
  thumbnail: string | null
  reporter: PublicUser
  created_at: string
}

export interface ReportImage {
  id: number
  url: string
  position: number
}

export interface HistoryItem {
  old_status: ReportStatus | ''
  new_status: ReportStatus
  changed_by: PublicUser | null
  note: string
  changed_at: string
}

export interface ReportPermissions {
  can_edit: boolean
  can_delete: boolean
  can_change_status: boolean
  allowed_next_statuses: ReportStatus[]
}

export interface ReportDetail extends ReportSummary {
  description: string
  images: ReportImage[]
  updated_at: string
  resolved_at: string | null
  history: HistoryItem[]
  permissions: ReportPermissions
}

export interface Paginated<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

// ---- Map (docs/API_CONTRACT.md, "Map and nearby") ----

/** The light version of a report used for map pins: no photos, no history. */
export interface MapMarker {
  id: number
  title: string
  latitude: number
  longitude: number
  category: string // the category slug
  status: ReportStatus
}

export interface MapResponse {
  count: number
  truncated: boolean // true when more than 500 reports are inside the box
  results: MapMarker[]
}

export interface NearbyReport extends ReportSummary {
  distance_m: number
}

/** Where the map should open. `bbox` is [west, south, east, north], or null when there are no reports yet. */
export interface MapExtent {
  count: number
  bbox: number[] | null
}

// ---- Moderation and admin (docs/API_CONTRACT.md, sections "Moderation" and "Admin") ----

export interface ModerationSummary {
  total: number
  by_status: Record<ReportStatus, number>
  oldest_pending_at: string | null
}

export interface AdminStats {
  total: number
  by_status: Record<ReportStatus, number>
  by_category: { slug: string; name: string; count: number }[]
  days: number
  per_day: { date: string; count: number }[]
  resolved_count: number
  average_resolution_hours: number | null
  users: { total: number; citizen: number; moderator: number; admin: number }
}

export interface AdminUser {
  id: number
  email: string
  display_name: string
  role: Role
  is_active: boolean
  date_joined: string
  reports_count: number
}
