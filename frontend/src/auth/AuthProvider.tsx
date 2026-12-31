import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { authApi, setSessionExpiredHandler } from '../lib/api'
import type { User } from '../types'
import { AuthContext, type AuthState } from './context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // If a refresh fails while the app is open (cookie expired, logged out elsewhere), drop the user.
    setSessionExpiredHandler(() => setUser(null))

    let cancelled = false
    authApi
      .restoreSession()
      .then((restored) => {
        if (!cancelled) setUser(restored)
      })
      .catch(() => {
        if (!cancelled) setUser(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
      setSessionExpiredHandler(null)
    }
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    setUser(await authApi.login(email, password))
  }, [])

  const register = useCallback(async (email: string, displayName: string, password: string) => {
    await authApi.register(email, displayName, password)
  }, [])

  const verifyEmail = useCallback(async (email: string, code: string) => {
    setUser(await authApi.verifyEmail(email, code))
  }, [])

  const logout = useCallback(async () => {
    try {
      await authApi.logout()
    } finally {
      setUser(null)
    }
  }, [])

  const value = useMemo<AuthState>(
    () => ({ user, loading, login, register, verifyEmail, logout, setUser }),
    [user, loading, login, register, verifyEmail, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
