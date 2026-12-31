import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AuthContext, type AuthState } from '../auth/context'
import { USER } from '../test/helpers'
import type { User } from '../types'
import { ProtectedRoute } from './ProtectedRoute'

function renderAt(path: string, user: User | null, loading = false, minimumRole?: 'moderator') {
  const auth: AuthState = {
    user,
    loading,
    login: async () => {},
    register: async () => {},
    verifyEmail: async () => {},
    logout: async () => {},
    setUser: () => {},
  }
  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<p>login page</p>} />
          <Route element={<ProtectedRoute minimumRole={minimumRole} />}>
            <Route path="/secret" element={<p>secret page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('ProtectedRoute', () => {
  it('redirects anonymous users to the login page', () => {
    renderAt('/secret', null)
    expect(screen.getByText('login page')).toBeInTheDocument()
  })

  it('shows a loading message (not the login page) while the session is being restored', () => {
    renderAt('/secret', null, true)
    expect(screen.getByText('Loading...')).toBeInTheDocument()
    expect(screen.queryByText('login page')).not.toBeInTheDocument()
  })

  it('lets a logged-in user through', () => {
    renderAt('/secret', USER)
    expect(screen.getByText('secret page')).toBeInTheDocument()
  })

  it('blocks a citizen from a moderator page', () => {
    renderAt('/secret', USER, false, 'moderator')
    expect(screen.getByText('Not allowed')).toBeInTheDocument()
  })

  it('lets an admin into a moderator page (roles are cumulative)', () => {
    renderAt('/secret', { ...USER, role: 'admin' }, false, 'moderator')
    expect(screen.getByText('secret page')).toBeInTheDocument()
  })
})
