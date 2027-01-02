import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApiState } from '../lib/api'
import { CATEGORIES, mockFetch, page, summary, USER } from '../test/helpers'
import { renderApp } from '../test/renderApp'

beforeEach(() => {
  resetApiState()
  localStorage.clear()
  document.cookie = 'csrftoken=test-csrf; path=/'
})
afterEach(() => vi.unstubAllGlobals())

const STATS = { filed: 1234, pending: 200, resolved: 1034, by_category: { pothole: 7 } }

function backend(opts: { loggedIn?: boolean; stats?: unknown; statsStatus?: number; reports?: unknown[] } = {}) {
  return mockFetch((url) => {
    if (url === '/api/auth/refresh/') return opts.loggedIn ? { status: 200, body: { access: 'tok' } } : { status: 401 }
    if (url === '/api/auth/me/') return { status: 200, body: USER }
    if (url === '/api/stats/') return { status: opts.statsStatus ?? 200, body: opts.stats ?? STATS }
    if (url === '/api/categories/') return { status: 200, body: CATEGORIES }
    if (url === '/api/reports/') return { status: 200, body: page(opts.reports ?? [summary()]) }
    throw new Error(`Unexpected request ${url}`)
  })
}

const kpis = (label = 'Live numbers') => within(screen.getByLabelText(label))

describe('Home page', () => {
  it('shows four stat cards with big numbers and percent sub-labels', async () => {
    backend()
    renderApp('/')
    expect(await kpis().findByText('1,234')).toBeInTheDocument()
    expect(kpis().getByText('Reports filed')).toBeInTheDocument()
    expect(kpis().getByText('200')).toBeInTheDocument()
    expect(kpis().getByText('16% pending')).toBeInTheDocument() // 200 of 1234
    expect(kpis().getByText('1,034')).toBeInTheDocument()
    expect(kpis().getByText('84% solved')).toBeInTheDocument() // 1034 of 1234
    expect(kpis().getByText('Resolution rate')).toBeInTheDocument()
    expect(kpis().getByText('84%')).toBeInTheDocument()
  })

  it('shows 0% (not a crash) on an empty site', async () => {
    backend({ stats: { filed: 0, pending: 0, resolved: 0, by_category: {} }, reports: [] })
    renderApp('/')
    expect(await kpis().findByText('0%')).toBeInTheDocument()
    expect(kpis().getByText('0% solved')).toBeInTheDocument()
  })

  it('keeps dashes and still works when the stats call fails', async () => {
    backend({ statsStatus: 500 })
    renderApp('/')
    expect(await screen.findByRole('link', { name: 'Pothole near college gate' })).toBeInTheDocument()
    expect(kpis().getAllByText('–')).toHaveLength(4)
  })

  it('lists the newest real reports and links to all of them', async () => {
    backend({ reports: [summary(), summary({ id: 13, title: 'Garbage heap' })] })
    renderApp('/')
    expect(await screen.findByRole('link', { name: 'Pothole near college gate' })).toHaveAttribute(
      'href',
      '/reports/12',
    )
    expect(screen.getByRole('link', { name: 'Garbage heap' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View all reports' })).toHaveAttribute('href', '/reports')
  })

  it('shows an invitation when there are no reports yet', async () => {
    backend({ reports: [] })
    renderApp('/')
    expect(await screen.findByText(/No reports yet/)).toBeInTheDocument()
  })

  it('has quick filter pills that link to the right lists', async () => {
    backend()
    renderApp('/')
    const main = screen.getByRole('main')
    expect(within(main).getByRole('link', { name: 'All reports' })).toHaveAttribute('href', '/reports')
    expect(within(main).getByRole('link', { name: 'Pending' })).toHaveAttribute('href', '/reports?status=PENDING')
    expect(within(main).getByRole('link', { name: 'Solved' })).toHaveAttribute('href', '/reports?status=RESOLVED')
    expect(within(main).getByRole('button', { name: 'Near me' })).toBeInTheDocument()
  })

  it('category chips link to the filtered list and show real counts', async () => {
    backend()
    renderApp('/')
    const chip = await screen.findByRole('link', { name: new RegExp(`^${CATEGORIES[0].name}\\s*7$`) })
    expect(chip).toHaveAttribute('href', `/reports?category=${CATEGORIES[0].slug}`)
    // a category nobody reported yet shows 0
    expect(screen.getByRole('link', { name: new RegExp(`^${CATEGORIES[1].name}\\s*0$`) })).toBeInTheDocument()
  })

  it('"Near me" opens the map at the visitor location', async () => {
    backend()
    const getCurrentPosition = vi.fn((ok: PositionCallback) =>
      ok({ coords: { latitude: 15.4909, longitude: 73.8278 } } as GeolocationPosition),
    )
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } })
    renderApp('/')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Near me' }))
    await waitFor(() => expect(window.location.pathname).toBe('/map'))
    expect(window.location.search).toBe('?lat=15.49090&lng=73.82780&zoom=16')
  })

  it('"Near me" explains what to do when the location is refused', async () => {
    backend()
    const getCurrentPosition = vi.fn((_ok: PositionCallback, fail: PositionErrorCallback) =>
      fail({ code: 1 } as GeolocationPositionError),
    )
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } })
    renderApp('/')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Near me' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not get your location')
    expect(window.location.pathname).toBe('/')
  })

  it('has one main action, the map, and the explore grid', async () => {
    backend()
    renderApp('/')
    const main = screen.getByRole('main')
    expect(within(main).getByRole('link', { name: 'Report a problem' })).toHaveAttribute('href', '/reports/new')
    expect(within(main).getByRole('link', { name: 'Open map' })).toHaveAttribute('href', '/map')
    expect(within(main).getByRole('link', { name: /How it works/ })).toHaveAttribute('href', '/faq')
    expect(within(main).getByRole('link', { name: /Contact & support/ })).toHaveAttribute('href', '/contact')
    expect(within(main).getByRole('link', { name: /Live map/ })).toHaveAttribute('href', '/map')
  })

  it('is translated when the language is Hindi, with Indian number grouping', async () => {
    localStorage.setItem('civiceye-lang', 'hi')
    backend({ stats: { filed: 123456, pending: 3, resolved: 2, by_category: {} } })
    renderApp('/')
    expect(await kpis('ताज़ा आँकड़े').findByText('1,23,456')).toBeInTheDocument()
    expect(kpis('ताज़ा आँकड़े').getByText('दर्ज रिपोर्ट')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'सभी रिपोर्ट देखें' })).toBeInTheDocument()
  })
})
