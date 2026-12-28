import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApiState } from '../lib/api'
import { CATEGORIES, detail, mockFetch, USER } from '../test/helpers'
import { renderApp } from '../test/renderApp'

beforeEach(() => {
  resetApiState()
  document.cookie = 'csrftoken=test-csrf; path=/'
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const photo = new File([new Uint8Array(50)], 'pothole.jpg', { type: 'image/jpeg' })

/** A logged-in session plus the categories list. Extra replies go through `extra`. */
function loggedIn(
  extra: (url: string, init?: RequestInit) => { status: number; body?: unknown } | undefined = () => undefined,
) {
  return mockFetch((url, init) => {
    const custom = extra(url, init)
    if (custom) return custom
    if (url === '/api/auth/refresh/') return { status: 200, body: { access: 'tok' } }
    if (url === '/api/auth/me/') return { status: 200, body: USER }
    if (url === '/api/categories/') return { status: 200, body: CATEGORIES }
    throw new Error(`Unexpected request ${url}`)
  })
}

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText(/^title/i), 'Pothole near gate')
  await user.selectOptions(screen.getByLabelText(/category/i), 'pothole')
  await user.type(screen.getByLabelText(/description/i), 'A deep pothole near the junction.')
  await user.upload(screen.getByLabelText(/add photos/i), photo)
  await user.type(screen.getByLabelText(/latitude/i), '15.4909')
  await user.type(screen.getByLabelText(/longitude/i), '73.8278')
}

describe('New report page', () => {
  it('sends anonymous visitors to log in first', async () => {
    mockFetch([{ status: 401 }])
    renderApp('/reports/new')
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })

  it('checks the form in the browser before calling the server', async () => {
    const calls = loggedIn()
    renderApp('/reports/new')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Send report' }))
    expect(await screen.findByText('Enter a title.')).toBeInTheDocument()
    expect(screen.getByText('Choose a category.')).toBeInTheDocument()
    expect(screen.getByText('Add at least one photo.')).toBeInTheDocument()
    expect(screen.getByText('Enter a latitude between -90 and 90.')).toBeInTheDocument()
    expect(calls.some((c) => c.url === '/api/reports/' && c.init?.method === 'POST')).toBe(false)
  })

  it('rejects coordinates outside the valid range', async () => {
    loggedIn()
    renderApp('/reports/new')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/latitude/i), '95')
    await user.type(screen.getByLabelText(/longitude/i), '200')
    await user.click(screen.getByRole('button', { name: 'Send report' }))
    expect(await screen.findByText('Enter a latitude between -90 and 90.')).toBeInTheDocument()
    expect(screen.getByText('Enter a longitude between -180 and 180.')).toBeInTheDocument()
  })

  it('sends the report as multipart form data and opens the new report', async () => {
    const calls = loggedIn((url, init) => {
      if (url === '/api/reports/' && init?.method === 'POST') return { status: 201, body: detail({ id: 77 }) }
      if (url === '/api/reports/77/') return { status: 200, body: detail({ id: 77 }) }
      return undefined
    })
    renderApp('/reports/new')
    const user = userEvent.setup()
    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Send report' }))

    expect(await screen.findByRole('heading', { name: 'Pothole near college gate' })).toBeInTheDocument()
    const post = calls.find((c) => c.url === '/api/reports/' && c.init?.method === 'POST')!
    const body = post.init!.body as FormData
    expect(body).toBeInstanceOf(FormData)
    expect(body.get('title')).toBe('Pothole near gate')
    expect(body.get('category')).toBe('pothole')
    expect(body.get('latitude')).toBe('15.4909')
    expect(body.get('longitude')).toBe('73.8278')
    expect(body.getAll('images')).toHaveLength(1)
    expect(body.has('address')).toBe(false) // optional and left empty
    const headers = (post.init!.headers ?? {}) as Record<string, string>
    expect(headers['Content-Type']).toBeUndefined() // the browser must add the multipart boundary itself
    expect(headers.Authorization).toBe('Bearer tok')
  })

  it('shows field errors returned by the server', async () => {
    loggedIn((url, init) =>
      url === '/api/reports/' && init?.method === 'POST'
        ? {
            status: 400,
            body: { images: ['photo.gif: this is not a valid JPEG, PNG or WebP image.'], title: ['Too long.'] },
          }
        : undefined,
    )
    renderApp('/reports/new')
    const user = userEvent.setup()
    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Send report' }))
    expect(await screen.findByText('Too long.')).toBeInTheDocument()
    expect(screen.getByText(/not a valid JPEG, PNG or WebP image/)).toBeInTheDocument()
  })

  it('shows the daily limit message from the server', async () => {
    loggedIn((url, init) =>
      url === '/api/reports/' && init?.method === 'POST'
        ? { status: 429, body: { detail: 'Daily limit of 10 reports reached. Try again in about 5 hour(s).' } }
        : undefined,
    )
    renderApp('/reports/new')
    const user = userEvent.setup()
    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Send report' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Daily limit of 10 reports reached')
  })

  it('fills the coordinates from the browser location', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: {
        getCurrentPosition: (ok: PositionCallback) =>
          ok({ coords: { latitude: 15.4909123, longitude: 73.8278456 } } as GeolocationPosition),
      },
    })
    loggedIn()
    renderApp('/reports/new')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /use my current location/i }))
    await waitFor(() => expect(screen.getByLabelText(/latitude/i)).toHaveValue('15.490912'))
    expect(screen.getByLabelText(/longitude/i)).toHaveValue('73.827846')
  })

  it('explains what to do when location permission is denied', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: {
        getCurrentPosition: (_ok: PositionCallback, fail: PositionErrorCallback) =>
          fail({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError),
      },
    })
    loggedIn()
    renderApp('/reports/new')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /use my current location/i }))
    expect(await screen.findByRole('status')).toHaveTextContent(/permission was denied/i)
  })
})
