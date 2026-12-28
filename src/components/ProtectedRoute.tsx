import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { hasRole, type Role } from '../types'
import { PageMessage } from './PageMessage'

/**
 * Wrap routes in this to require a login. Optionally require a minimum role.
 * NOTE: this only decides what the screen shows. The real protection is the permission checks
 * in Django, because anyone can edit JavaScript in their own browser.
 */
export function ProtectedRoute({ minimumRole }: { minimumRole?: Role }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <PageMessage title="Loading..." />
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />
  if (minimumRole && !hasRole(user, minimumRole)) {
    return <PageMessage title="Not allowed" text="Your account does not have access to this page." />
  }
  return <Outlet />
}
