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
  id: number | null // null when the person is masked on an anonymous report
  display_name: string
}

// ---- Community: votes, comments, follow (docs/API_CONTRACT.md, Step 8) ----

export type VoteKind = 'STILL_EXISTS' | 'ALREADY_FIXED' | 'INCORRECT'

export const VOTE_KINDS: VoteKind[] = ['STILL_EXISTS', 'ALREADY_FIXED', 'INCORRECT']

export const VOTE_LABELS: Record<VoteKind, string> = {
  STILL_EXISTS: 'Still exists',
  ALREADY_FIXED: 'Already fixed',
  INCORRECT: 'Incorrect',
}

export type VoteCounts = Record<VoteKind, number>

export interface ProofImage {
  id: number
  url: string
  position: number
}

export interface Vote {
  id: number
  kind: VoteKind
  user: PublicUser
  images: ProofImage[]
  created_at: string
  updated_at: string
}

export interface CommentItem {
  id: number
  author: PublicUser
  body: string
  is_hidden: boolean
  hidden_at: string | null
  hidden_by: PublicUser | null
  images: ProofImage[]
  created_at: string
  permissions: { can_delete: boolean; can_hide: boolean; can_unhide: boolean }
}

export interface CommunityInfo {
  can_vote: boolean
  can_comment: boolean
  can_follow: boolean
  my_vote: Vote | null
  is_following: boolean
  followers_count: number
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
  is_anonymous: boolean
  created_at: string
  vote_counts: VoteCounts
  comments_count: number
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
  community: CommunityInfo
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

/** The three public numbers on the home page (GET /api/stats/). */
export interface PublicStats {
  filed: number
  pending: number
  resolved: number
  /** Public reports per category slug, e.g. { pothole: 12 }. Categories with none are missing. */
  by_category: Record<string, number>
}
