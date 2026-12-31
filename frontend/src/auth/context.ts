import { createContext, useContext } from 'react'
import type { User } from '../types'

export interface AuthState {
  /** The logged-in user, or null. */
  user: User | null
  /** true until the first "am I logged in?" check (the refresh call at startup) has finished. */
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  /** Creates the account and emails a code. The person is NOT logged in until verifyEmail succeeds. */
  register: (email: string, displayName: string, password: string) => Promise<void>
  verifyEmail: (email: string, code: string) => Promise<void>
  logout: () => Promise<void>
  setUser: (user: User) => void
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}
