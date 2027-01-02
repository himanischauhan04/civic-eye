import { screen, within } from '@testing-library/react'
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

function backend(opts: { loggedIn?: boolean; stats?: unknown; statsStatus?: number; reports?: unknown[] } = {}) {
  return mockFetch((url) => {
    if (url === '/api/auth/refresh/') return opts.loggedIn ? { status: 200, body: { access: 'tok' } } : { status: 401 }
    if (url === '/api/auth/me/') return { status: 200, body: USER }
    if (url === '/api/stats/')
      return { status: opts.statsStatus ?? 200, body: opts.stats ?? { filed: 1234, pending: 200, resolved: 1034 } }
    if (url === '/api/categories/') return { status: 200, body: CATEGORIES }
    if (url === '/api/reports/') return { status: 200, body: page(opts.reports ?? [summary()]) }
    throw new Error(`Unexpected request ${url}`)
  })
}

describe('Home page', () => {
  it('shows the live numbers from the server', async () => {
    backend()
    renderApp('/')
    expect(await screen.findByText('1,234')).toBeInTheDocument()
    expect(screen.getByText('Reports filed')).toBeInTheDocument()
    expect(screen.getByText('200')).toBeInTheDocument()
    expect(screen.getByText('Cases pending')).toBeInTheDocument()
    expect(screen.getByText('1,034')).toBeInTheDocument()
    expect(screen.getByText('Solved')).toBeInTheDocument()
  })

  it('keeps dashes and still works when the stats call fails', async () => {
    backend({ statsStatus: 500 })
    renderApp('/')
    expect(await screen.findByRole('link', { name: 'Pothole near college gate' })).toBeInTheDocument()
    expect(screen.getAllByText('–')).toHaveLength(3)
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

  it('category chips link to the filtered list', async () => {
    backend()
    renderApp('/')
    const chip = await screen.findByRole('link', { name: CATEGORIES[0].name })
    expect(chip).toHaveAttribute('href', `/reports?category=${CATEGORIES[0].slug}`)
  })

  it('offers sign-up to visitors and report/browse to logged-in users', async () => {
    backend()
    const first = renderApp('/')
    expect(await screen.findByRole('link', { name: 'Create an account' })).toBeInTheDocument()
    first.unmount()
    resetApiState()
    backend({ loggedIn: true })
    renderApp('/')
    expect(await screen.findByText(/Welcome back, Asha/)).toBeInTheDocument()
    const main = screen.getByRole('main')
    expect(within(main).getByRole('link', { name: 'Browse reports' })).toHaveAttribute('href', '/reports')
    expect(within(main).getByRole('link', { name: 'Report a problem' })).toHaveAttribute('href', '/reports/new')
  })

  it('is translated when the language is Hindi, with numbers in the Indian format', async () => {
    localStorage.setItem('civiceye-lang', 'hi')
    backend({ stats: { filed: 123456, pending: 3, resolved: 2 } })
    renderApp('/')
    expect(await screen.findByText('दर्ज रिपोर्ट')).toBeInTheDocument()
    expect(screen.getByText('1,23,456')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'सभी रिपोर्ट देखें' })).toBeInTheDocument()
  })
})
