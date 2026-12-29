import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApiState } from '../lib/api'
import { CATEGORIES, detail, mockFetch, page, USER } from '../test/helpers'
import { resetMap } from '../test/mockLeaflet'
import { renderApp } from '../test/renderApp'

vi.mock('react-leaflet', async () => (await import('../test/mockLeaflet')).reactLeafletMock)

beforeEach(() => {
  resetMap()
  resetApiState()
  document.cookie = 'csrftoken=test-csrf; path=/'
})
afterEach(() => vi.unstubAllGlobals())

type Reply = { status: number; body?: unknown }

function backend(report: Reply, extra: (url: string, init?: RequestInit) => Reply | undefined = () => undefined) {
  return mockFetch((url, init) => {
    const custom = extra(url, init)
    if (custom) return custom
    if (url === '/api/auth/refresh/') return { status: 200, body: { access: 'tok' } }
    if (url === '/api/auth/me/') return { status: 200, body: USER }
    if (url === '/api/categories/') return { status: 200, body: CATEGORIES }
    if (url === '/api/reports/12/') return report
    if (url.startsWith('/api/reports/')) return { status: 200, body: page([]) }
    throw new Error(`Unexpected request ${url}`)
  })
}

const OWNER = { can_edit: true, can_delete: true, can_change_status: false, allowed_next_statuses: [] }

describe('Report detail', () => {
  it('shows the report, its photos, location and history', async () => {
    backend({ status: 200, body: detail() })
    renderApp('/reports/12')
    expect(await screen.findByRole('heading', { name: 'Pothole near college gate' })).toBeInTheDocument()
    expect(screen.getByText('A deep pothole that damages two-wheelers.')).toBeInTheDocument()
    expect(screen.getByText('15.49090, 73.82780')).toBeInTheDocument()
    const pin = screen.getByTestId('marker') // the mini map shows exactly this report
    expect(pin).toHaveAttribute('data-lat', '15.4909')
    expect(pin).toHaveAttribute('data-lng', '73.8278')
    expect(screen.getByRole('link', { name: 'See on the full map' })).toHaveAttribute(
      'href',
      '/map?lat=15.4909&lng=73.8278&zoom=17',
    )
    expect(screen.getByText('Reported')).toBeInTheDocument() // first history entry
    expect(screen.getByAltText(/Photo 1 of 2/)).toHaveAttribute('src', 'http://localhost/media/a.jpg')
    expect(screen.getByRole('button', { name: 'Show photo 2' })).toBeInTheDocument()
  })

  it('waits for the login check before asking for the report (a rejected report is hidden from anonymous visitors)', async () => {
    let loggedIn = false
    backend({ status: 200, body: detail({ status: 'REJECTED' }) }, (url) => {
      if (url === '/api/auth/me/') {
        loggedIn = true
        return { status: 200, body: USER }
      }
      if (url === '/api/reports/12/' && !loggedIn) return { status: 404, body: { detail: 'Not found.' } }
    })
    renderApp('/reports/12')
    expect(await screen.findByRole('heading', { name: 'Pothole near college gate' })).toBeInTheDocument()
    expect(screen.queryByText('Report not found')).not.toBeInTheDocument()
  })

  it('switches photos with the thumbnails', async () => {
    backend({ status: 200, body: detail() })
    renderApp('/reports/12')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Show photo 2' }))
    expect(screen.getByAltText(/Photo 2 of 2/)).toHaveAttribute('src', 'http://localhost/media/b.jpg')
  })

  it('hides Edit and Delete when the server does not allow them', async () => {
    backend({ status: 200, body: detail() })
    renderApp('/reports/12')
    await screen.findByRole('heading', { name: 'Pothole near college gate' })
    expect(screen.queryByRole('button', { name: /edit/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
  })

  it('shows "not found" for a missing report', async () => {
    backend({ status: 404, body: { detail: 'Not found.' } })
    renderApp('/reports/12')
    expect(await screen.findByText('Report not found')).toBeInTheDocument()
  })

  it('lets the owner edit the text fields', async () => {
    const calls = backend({ status: 200, body: detail({ permissions: OWNER }) }, (url, init) =>
      url === '/api/reports/12/' && init?.method === 'PATCH'
        ? { status: 200, body: detail({ title: 'New title', permissions: OWNER }) }
        : undefined,
    )
    renderApp('/reports/12')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /edit/i }))
    const title = screen.getByLabelText('Title')
    await user.clear(title)
    await user.type(title, 'New title')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByRole('heading', { name: 'New title' })).toBeInTheDocument()
    const patch = calls.find((c) => c.init?.method === 'PATCH')!
    expect(JSON.parse(patch.init!.body as string)).toEqual({
      title: 'New title',
      description: 'A deep pothole that damages two-wheelers.',
      category: 'pothole',
      address: 'NIT Goa Road',
    })
  })

  it('shows server errors while editing', async () => {
    backend({ status: 200, body: detail({ permissions: OWNER }) }, (_url, init) =>
      init?.method === 'PATCH'
        ? { status: 400, body: { description: ['Ensure this field has at least 10 characters.'] } }
        : undefined,
    )
    renderApp('/reports/12')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /edit/i }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Ensure this field has at least 10 characters.')).toBeInTheDocument()
  })

  it('asks before deleting, then deletes and goes to My reports', async () => {
    const calls = backend({ status: 200, body: detail({ permissions: OWNER }) }, (url, init) =>
      url === '/api/reports/12/' && init?.method === 'DELETE' ? { status: 204 } : undefined,
    )
    renderApp('/reports/12')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /delete/i }))
    expect(calls.some((c) => c.init?.method === 'DELETE')).toBe(false) // nothing happens until confirmed
    await user.click(screen.getByRole('button', { name: 'Yes, delete report' }))
    await waitFor(() => expect(window.location.pathname).toBe('/my-reports'))
    expect(calls.some((c) => c.init?.method === 'DELETE')).toBe(true)
  })

  it('can cancel the delete', async () => {
    backend({ status: 200, body: detail({ permissions: OWNER }) })
    renderApp('/reports/12')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /delete/i }))
    await user.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})
