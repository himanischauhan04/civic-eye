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
