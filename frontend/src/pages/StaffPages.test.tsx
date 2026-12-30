import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatAge } from '../lib/format'
import { resetApiState } from '../lib/api'
import { CATEGORIES, detail, mockFetch, page, summary, USER } from '../test/helpers'
import { resetMap } from '../test/mockLeaflet'
import { renderApp } from '../test/renderApp'

vi.mock('react-leaflet', async () => (await import('../test/mockLeaflet')).reactLeafletMock)

// The admin page loads on demand (with the chart library). Load it once up front so the first test that
// opens it does not pay for compiling Recharts inside its own 5-second limit.
beforeAll(async () => {
  await import('./AdminDashboard')
}, 60_000)

beforeEach(() => {
  resetMap()
  resetApiState()
  document.cookie = 'csrftoken=test-csrf; path=/'
})
afterEach(() => vi.unstubAllGlobals())

type Reply = { status: number; body?: unknown }

const MOD = { ...USER, id: 2, display_name: 'Meera', role: 'moderator' as const }
const ADMIN = { ...USER, id: 3, display_name: 'Himani', role: 'admin' as const }

const BY_STATUS = { PENDING: 4, UNDER_REVIEW: 2, ACKNOWLEDGED: 1, IN_PROGRESS: 1, RESOLVED: 3, REJECTED: 1 }
const STATS = {
  total: 12,
  by_status: BY_STATUS,
  by_category: [
    { slug: 'pothole', name: 'Pothole', count: 7 },
    { slug: 'garbage', name: 'Garbage', count: 5 },
  ],
  days: 30,
  per_day: [
    { date: '2026-12-28', count: 2 },
    { date: '2026-12-29', count: 3 },
  ],
  resolved_count: 3,
  average_resolution_hours: 30,
  users: { total: 3, citizen: 1, moderator: 1, admin: 1 },
}
const USERS = [
  {
    id: 3,
    email: 'h@example.com',
    display_name: 'Himani',
    role: 'admin',
    is_active: true,
    date_joined: '2026-12-01T00:00:00Z',
    reports_count: 0,
  },
  {
    id: 5,
    email: 'c@example.com',
    display_name: 'Chandra',
    role: 'citizen',
    is_active: true,
    date_joined: '2026-12-02T00:00:00Z',
    reports_count: 2,
  },
]

function backend(
  me: Record<string, unknown>,
  extra: (url: string, init?: RequestInit) => Reply | undefined = () => undefined,
) {
  return mockFetch((url, init) => {
    const custom = extra(url, init)
    if (custom) return custom
    if (url === '/api/auth/refresh/') return { status: 200, body: { access: 'tok' } }
    if (url === '/api/auth/me/') return { status: 200, body: me }
    if (url === '/api/categories/') return { status: 200, body: CATEGORIES }
    if (url === '/api/moderation/summary/')
      return { status: 200, body: { total: 12, by_status: BY_STATUS, oldest_pending_at: '2026-12-20T00:00:00Z' } }
    if (url.startsWith('/api/moderation/reports/'))
      return {
        status: 200,
        body: page([summary(), summary({ id: 13, title: 'Broken light', status: 'UNDER_REVIEW' })]),
      }
    if (url.startsWith('/api/admin/stats/')) return { status: 200, body: STATS }
    if (url.startsWith('/api/admin/users/')) return { status: 200, body: page(USERS) }
    if (url.startsWith('/api/reports/')) return { status: 200, body: page([]) }
    throw new Error(`Unexpected request ${url}`)
  })
}

const STAFF_PERMS = {
  can_edit: false,
  can_delete: false,
  can_change_status: true,
  allowed_next_statuses: ['UNDER_REVIEW', 'REJECTED'],
}

describe('Change status panel', () => {
  it('lets a moderator move a report and shows the new history entry', async () => {
    const after = detail({
      status: 'UNDER_REVIEW',
      permissions: { ...STAFF_PERMS, allowed_next_statuses: ['ACKNOWLEDGED', 'REJECTED'] },
      history: [
        {
          old_status: 'PENDING',
          new_status: 'UNDER_REVIEW',
          changed_by: { id: 2, display_name: 'Meera' },
          note: 'Checked the photos',
          changed_at: '2026-12-29T09:00:00Z',
        },
      ],
    })
    const calls = backend(MOD, (url) => {
      if (url === '/api/reports/12/status/') return { status: 200, body: after }
      if (url === '/api/reports/12/') return { status: 200, body: detail({ permissions: STAFF_PERMS }) }
    })
    renderApp('/reports/12')
    const user = userEvent.setup()
    const panel = (await screen.findByRole('heading', { name: 'Change status' })).closest('section') as HTMLElement
    expect(
      within(panel)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Under review', 'Rejected'])
    await user.type(within(panel).getByLabelText(/Note/), 'Checked the photos')
    await user.click(within(panel).getByRole('button', { name: 'Save status' }))

    expect(await screen.findByText('Marked under review')).toBeInTheDocument()
    expect(screen.getByText('Checked the photos')).toBeInTheDocument()
    const post = calls.find((c) => c.url === '/api/reports/12/status/')!
    expect(JSON.parse(String(post.init?.body))).toEqual({ status: 'UNDER_REVIEW', note: 'Checked the photos' })
    // the panel now offers the next moves only
    const options = within(
      screen.getByRole('heading', { name: 'Change status' }).closest('section') as HTMLElement,
    ).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['Acknowledged', 'Rejected'])
  })

  it('shows the server message when a note is missing', async () => {
    backend(MOD, (url) => {
      if (url === '/api/reports/12/status/')
        return { status: 400, body: { note: ['Say why. The reporter and everyone else will see this note.'] } }
      if (url === '/api/reports/12/') return { status: 200, body: detail({ permissions: STAFF_PERMS }) }
    })
    renderApp('/reports/12')
    const user = userEvent.setup()
    await user.selectOptions(await screen.findByLabelText('Move to'), 'REJECTED')
    expect(screen.getByText('Note (required)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save status' }))
    expect(await screen.findByText(/Say why/)).toBeInTheDocument()
  })

  it('tells a moderator that only an admin can reopen a finished report', async () => {
    backend(MOD, (url) => {
      if (url === '/api/reports/12/')
        return {
          status: 200,
          body: detail({
            status: 'RESOLVED',
            permissions: { ...STAFF_PERMS, can_change_status: false, allowed_next_statuses: [] },
          }),
        }
    })
    renderApp('/reports/12')
    expect(await screen.findByText('Only an admin can reopen this report.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save status' })).not.toBeInTheDocument()
  })

  it('offers an admin to reopen with a required note', async () => {
    backend(ADMIN, (url) => {
      if (url === '/api/reports/12/')
        return {
          status: 200,
          body: detail({
            status: 'RESOLVED',
            permissions: { ...STAFF_PERMS, allowed_next_statuses: ['UNDER_REVIEW'] },
          }),
        }
    })
    renderApp('/reports/12')
    expect(await screen.findByLabelText('Reopen as')).toBeInTheDocument()
    expect(screen.getByText('Note (required)')).toBeInTheDocument()
  })

  it('is not shown to a citizen', async () => {
    backend(USER, (url) => {
      if (url === '/api/reports/12/') return { status: 200, body: detail() }
    })
    renderApp('/reports/12')
    await screen.findByRole('heading', { name: 'Pothole near college gate' })
    expect(screen.queryByRole('heading', { name: 'Change status' })).not.toBeInTheDocument()
  })
})

describe('Moderation page', () => {
  it('lists the queue with counts and filters by clicking a status tile', async () => {
    const calls = backend(MOD)
    renderApp('/moderation')
    const user = userEvent.setup()
    expect(await screen.findByRole('link', { name: 'Pothole near college gate' })).toHaveAttribute(
      'href',
      '/reports/12',
    )
    expect(screen.getByText(/The oldest pending report was sent/)).toBeInTheDocument()
    const tiles = screen.getByRole('list', { name: 'Reports by status' })
    expect(within(tiles).getByRole('button', { name: /Pending/ })).toHaveTextContent('4')
    await user.click(within(tiles).getByRole('button', { name: /Under review/ }))
    await waitFor(() =>
      expect(calls.some((c) => c.url.includes('/api/moderation/reports/?status=UNDER_REVIEW'))).toBe(true),
    )
  })

  it('asks for the oldest reports first by default', async () => {
    const calls = backend(MOD)
    renderApp('/moderation')
    await screen.findByRole('link', { name: 'Broken light' })

    expect(calls.find((c) => c.url.startsWith('/api/moderation/reports/'))?.url).toBe(
      '/api/moderation/reports/?ordering=created_at',
    )
  })

  it('is closed to citizens', async () => {
    const calls = backend(USER)
    renderApp('/moderation')
    expect(await screen.findByText('Not allowed')).toBeInTheDocument()
    expect(calls.some((c) => c.url.startsWith('/api/moderation/'))).toBe(false)
  })
})

describe('Admin dashboard', () => {
  it('shows the numbers and the people table', async () => {
    backend(ADMIN)
    renderApp('/admin')
    expect(await screen.findByText('Total reports')).toBeInTheDocument()
    expect(screen.getByText('30.0 hours')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Bar chart of new reports per day/ })).toBeInTheDocument()
    expect(await screen.findByText('Chandra')).toBeInTheDocument()
  })

  it('changes a role and confirms it', async () => {
    const calls = backend(ADMIN, (url, init) => {
      if (url === '/api/admin/users/5/' && init?.method === 'PATCH')
        return { status: 200, body: { ...USERS[1], role: 'moderator' } }
    })
    renderApp('/admin')
    const user = userEvent.setup()
    await user.selectOptions(await screen.findByLabelText('Role for Chandra'), 'moderator')
    expect(await screen.findByText('Chandra is now moderator.')).toBeInTheDocument()
    const patch = calls.find((c) => c.init?.method === 'PATCH')!
    expect(JSON.parse(String(patch.init?.body))).toEqual({ role: 'moderator' })
    expect(screen.getByLabelText('Role for Chandra')).toHaveValue('moderator')
  })

  it('disables the admin\u2019s own role', async () => {
    backend(ADMIN)
    renderApp('/admin')
    expect(await screen.findByLabelText('Role for Himani')).toBeDisabled()
    expect(screen.getByLabelText('Role for Chandra')).toBeEnabled()
  })

  it('shows the server message when a role change is refused', async () => {
    backend(ADMIN, (_url, init) => {
      if (init?.method === 'PATCH')
        return { status: 403, body: { detail: 'You cannot change your own role. Ask another admin.' } }
    })
    renderApp('/admin')
    const user = userEvent.setup()
    await user.selectOptions(await screen.findByLabelText('Role for Chandra'), 'admin')
    expect(await screen.findByRole('alert')).toHaveTextContent('You cannot change your own role')
  })

  it('is closed to moderators', async () => {
    const calls = backend(MOD)
    renderApp('/admin')
    expect(await screen.findByText('Not allowed')).toBeInTheDocument()
    expect(calls.some((c) => c.url.startsWith('/api/admin/'))).toBe(false)
  })
})

describe('Navbar links by role', () => {
  it('shows Moderation to moderators only, and Admin to admins only', async () => {
    backend(MOD)
    const first = renderApp('/reports')
    expect(await screen.findByRole('link', { name: 'Moderation' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument()
    first.unmount()
    resetApiState()
    vi.unstubAllGlobals()

    backend(ADMIN)
    renderApp('/reports')
    expect(await screen.findByRole('link', { name: 'Admin' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Moderation' })).toBeInTheDocument()
  })

  it('shows neither to citizens', async () => {
    backend(USER)
    renderApp('/reports')
    await screen.findByRole('link', { name: 'My reports' })
    expect(screen.queryByRole('link', { name: 'Moderation' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument()
  })
})

describe('formatAge', () => {
  const now = new Date('2026-12-29T12:00:00Z').getTime()
  it.each([
    ['2026-12-29T11:59:50Z', 'just now'],
    ['2026-12-29T11:59:00Z', '1 minute ago'],
    ['2026-12-29T09:00:00Z', '3 hours ago'],
    ['2026-12-26T12:00:00Z', '3 days ago'],
    ['2026-12-30T12:00:00Z', 'just now'],
  ])('%s -> %s', (iso, text) => expect(formatAge(iso, now)).toBe(text))
})
