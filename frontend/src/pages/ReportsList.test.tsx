import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApiState } from '../lib/api'
import { CATEGORIES, mockFetch, page, summary, USER } from '../test/helpers'
import { renderApp } from '../test/renderApp'

beforeEach(() => {
  resetApiState()
  document.cookie = 'csrftoken=test-csrf; path=/'
})
afterEach(() => vi.unstubAllGlobals())

function backend(loggedIn: boolean, list: (url: string) => unknown = () => page([summary()])) {
  return mockFetch((url) => {
    if (url === '/api/auth/refresh/') return loggedIn ? { status: 200, body: { access: 'tok' } } : { status: 401 }
    if (url === '/api/auth/me/') return { status: 200, body: USER }
    if (url === '/api/categories/') return { status: 200, body: CATEGORIES }
    if (url.startsWith('/api/reports/')) return { status: 200, body: list(url) }
    throw new Error(`Unexpected request ${url}`)
  })
}

const listUrls = (calls: { url: string }[]) => calls.map((c) => c.url).filter((u) => u.startsWith('/api/reports/'))

describe('Reports list', () => {
  it('shows reports as cards for anonymous visitors', async () => {
    backend(false, () => page([summary(), summary({ id: 13, title: 'Garbage heap', status: 'RESOLVED' })]))
    renderApp('/reports')
    expect(await screen.findByRole('link', { name: 'Pothole near college gate' })).toHaveAttribute(
      'href',
      '/reports/12',
    )
    expect(screen.getByRole('link', { name: 'Garbage heap' })).toBeInTheDocument()
    const cards = screen.getAllByRole('article')
    expect(cards).toHaveLength(2)
    expect(within(cards[1]).getByText('Resolved')).toBeInTheDocument()
    expect(within(cards[0]).getByText('Pending')).toBeInTheDocument()
    expect(screen.getByText('2 reports')).toBeInTheDocument()
  })

  it('shows a friendly empty state', async () => {
    backend(false, () => page([]))
    renderApp('/reports')
    expect(await screen.findByText('No reports yet')).toBeInTheDocument()
  })

  it('reads the filters from the address and sends them to the server', async () => {
    const calls = backend(false)
    renderApp('/reports?category=garbage&status=RESOLVED&search=heap&page=2&ordering=created_at')
    await screen.findByText('1 report')
    expect(listUrls(calls)).toContain(
      '/api/reports/?page=2&search=heap&category=garbage&status=RESOLVED&ordering=created_at',
    )
  })

  it('changing a filter updates the address and starts again from page 1', async () => {
    const calls = backend(false)
    renderApp('/reports?page=3')
    const user = userEvent.setup()
    await user.selectOptions(await screen.findByLabelText('Category'), 'pothole')
    await waitFor(() => expect(window.location.search).toBe('?category=pothole'))
    await waitFor(() => expect(listUrls(calls)).toContain('/api/reports/?category=pothole'))
  })

  it('searching sends the text', async () => {
    const calls = backend(false)
    renderApp('/reports')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Search'), 'streetlight{enter}')
    await waitFor(() => expect(listUrls(calls)).toContain('/api/reports/?search=streetlight'))
  })

  it('shows "no match" with a way to clear the filters', async () => {
    backend(false, () => page([]))
    renderApp('/reports?search=zzz')
    expect(await screen.findByText('No reports match these filters')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(window.location.search).toBe(''))
  })

  it('pages through results', async () => {
    const calls = backend(false, () => page([summary()], 45))
    renderApp('/reports')
    expect(await screen.findByText('Page 1 of 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled()
    await userEvent.setup().click(screen.getByRole('button', { name: /next/i }))
    await waitFor(() => expect(listUrls(calls)).toContain('/api/reports/?page=2'))
  })

  it('shows an error message when the list cannot be loaded', async () => {
    mockFetch((url) => {
      if (url === '/api/auth/refresh/') return { status: 401 }
      if (url === '/api/categories/') return { status: 200, body: CATEGORIES }
      return { status: 500, body: {} }
    })
    renderApp('/reports')
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
  })

  it('My reports needs a login and asks only for my own reports', async () => {
    backend(false)
    renderApp('/my-reports')
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })

  it('My reports sends mine=true', async () => {
    const calls = backend(true, () => page([]))
    renderApp('/my-reports')
    expect(await screen.findByText('You have not reported anything yet')).toBeInTheDocument()
    expect(listUrls(calls)).toContain('/api/reports/?mine=true')
  })
})
