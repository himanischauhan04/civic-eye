import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { resetApiState } from './lib/api'
import { CATEGORIES, mockFetch, page, USER } from './test/helpers'

beforeEach(() => {
  resetApiState()
  window.history.pushState({}, '', '/')
  document.cookie = 'csrftoken=test-csrf; path=/'
})

afterEach(() => vi.unstubAllGlobals())

/** What the Home page asks for besides the session. */
function homeData(url: string) {
  if (url === '/api/stats/') return { status: 200, body: { filed: 3, pending: 2, resolved: 1, by_category: {} } }
  if (url === '/api/categories/') return { status: 200, body: CATEGORIES }
  if (url.startsWith('/api/reports/')) return { status: 200, body: page([]) }
  return null
}

describe('App', () => {
  it('shows the logged-out navbar when there is no session', async () => {
    mockFetch([{ status: 401, body: { detail: 'Refresh token missing.' } }])
    render(<App />)
    expect(await screen.findByRole('link', { name: 'Register' })).toBeInTheDocument()
  })

  it('restores the session on startup', async () => {
    mockFetch((url) => {
      if (url === '/api/auth/refresh/') return { status: 200, body: { access: 'tok' } }
      if (url === '/api/auth/me/') return { status: 200, body: USER }
      return homeData(url) ?? { status: 404 }
    })
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Log out' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Asha' })).toBeInTheDocument()
  })

  it('sends an anonymous visitor of /account to the login page', async () => {
    window.history.pushState({}, '', '/account')
    mockFetch([{ status: 401 }])
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })

  it('shows the backend message when the password is wrong', async () => {
    window.history.pushState({}, '', '/login')
    mockFetch([
      { status: 401 }, // startup refresh
      { status: 401, body: { detail: 'Invalid email or password.' } }, // login
    ])
    render(<App />)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.')
  })

  it('shows field errors from the server on the register form', async () => {
    window.history.pushState({}, '', '/register')
    mockFetch([{ status: 401 }, { status: 400, body: { email: ['A user with this email already exists.'] } }])
    render(<App />)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('Display name'), 'Asha')
    await user.type(screen.getByLabelText('Password'), 'Str0ng-pass-123')
    await user.type(screen.getByLabelText('Confirm password'), 'Str0ng-pass-123')
    await user.click(screen.getByRole('button', { name: 'Register' }))
    expect(await screen.findByText('A user with this email already exists.')).toBeInTheDocument()
  })

  it('does not call the server when the two passwords differ', async () => {
    window.history.pushState({}, '', '/register')
    const calls = mockFetch([{ status: 401 }])
    render(<App />)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), 'a@b.com')
    await user.type(screen.getByLabelText('Display name'), 'A')
    await user.type(screen.getByLabelText('Password'), 'one-password-1')
    await user.type(screen.getByLabelText('Confirm password'), 'other-password-1')
    await user.click(screen.getByRole('button', { name: 'Register' }))
    expect(await screen.findByText('Passwords do not match.')).toBeInTheDocument()
    await waitFor(() => expect(calls).toHaveLength(1)) // only the startup refresh
  })

  it('logs out and returns to the logged-out navbar', async () => {
    const calls = mockFetch((url) => {
      if (url === '/api/auth/refresh/') return { status: 200, body: { access: 'tok' } }
      if (url === '/api/auth/me/') return { status: 200, body: USER }
      if (url === '/api/auth/logout/') return { status: 204 }
      return homeData(url) ?? { status: 404 }
    })
    render(<App />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('link', { name: 'Register' })).toBeInTheDocument()
    expect(calls.some((c) => c.url === '/api/auth/logout/')).toBe(true)
  })
})
