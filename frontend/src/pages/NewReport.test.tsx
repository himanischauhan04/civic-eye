import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApiState } from '../lib/api'
import { CATEGORIES, detail, mockFetch, USER } from '../test/helpers'
import { clickMap, fakeMap, resetMap } from '../test/mockLeaflet'
import { renderApp } from '../test/renderApp'

vi.mock('react-leaflet', async () => (await import('../test/mockLeaflet')).reactLeafletMock)

beforeEach(() => {
  resetMap()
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
  clickMap(15.4909, 73.8278)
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
    expect(screen.getByText('Click the map to mark where the problem is.')).toBeInTheDocument()
    expect(calls.some((c) => c.url === '/api/reports/' && c.init?.method === 'POST')).toBe(false)
  })

  it('has no typed coordinate boxes: the place is chosen on the map', async () => {
    loggedIn()
    renderApp('/reports/new')
    await screen.findByRole('button', { name: 'Send report' })
    expect(screen.queryByLabelText(/latitude/i)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/longitude/i)).not.toBeInTheDocument()
    expect(screen.getByText(/no spot chosen yet/i)).toBeInTheDocument()
    expect(screen.queryByTestId('marker')).not.toBeInTheDocument()
  })

  it('drops a pin where the map is clicked and shows the coordinates read-only', async () => {
    loggedIn()
    renderApp('/reports/new')
    await screen.findByRole('button', { name: 'Send report' })
    clickMap(15.4909123, 73.8278456)
    const pin = await screen.findByTestId('marker')
    expect(pin).toHaveAttribute('data-lat', '15.4909123')
    expect(pin).toHaveAttribute('data-lng', '73.8278456')
    expect(screen.getByText('Chosen spot: 15.49091, 73.82785')).toBeInTheDocument()
    // a second click moves the one pin, it does not add another
    clickMap(15.5, 73.9)
    expect(await screen.findByText('Chosen spot: 15.50000, 73.90000')).toBeInTheDocument()
    expect(screen.getAllByTestId('marker')).toHaveLength(1)
  })

  it('moves the spot when the pin is dragged', async () => {
    loggedIn()
    renderApp('/reports/new')
    const user = userEvent.setup()
    await screen.findByRole('button', { name: 'Send report' })
    clickMap(15.4909, 73.8278)
    await user.click(await screen.findByRole('button', { name: /drag the pin north/i }))
    expect(screen.getByText('Chosen spot: 15.49190, 73.82780')).toBeInTheDocument()
  })

  it('clears the "choose a spot" error once a spot is chosen', async () => {
    loggedIn()
    renderApp('/reports/new')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Send report' }))
    expect(await screen.findByText('Click the map to mark where the problem is.')).toBeInTheDocument()
    clickMap(15.4909, 73.8278)
    await waitFor(() =>
      expect(screen.queryByText('Click the map to mark where the problem is.')).not.toBeInTheDocument(),
    )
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
    expect(body.get('latitude')).toBe('15.490900') // rounded to 6 decimals, about 10 cm
    expect(body.get('longitude')).toBe('73.827800')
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

  it('shows a coordinate error from the server under the map', async () => {
    loggedIn((url, init) =>
      url === '/api/reports/' && init?.method === 'POST'
        ? { status: 400, body: { latitude: ['Ensure this value is less than or equal to 90.'] } }
        : undefined,
    )
    renderApp('/reports/new')
    const user = userEvent.setup()
    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Send report' }))
    expect(await screen.findByText(/less than or equal to 90/)).toBeInTheDocument()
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

  it('puts the pin on the browser location and moves the map there', async () => {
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
    expect(await screen.findByText('Chosen spot: 15.49091, 73.82785')).toBeInTheDocument()
    expect(screen.getByTestId('marker')).toHaveAttribute('data-lat', '15.4909123')
    await waitFor(() => expect(fakeMap.flyTo).toHaveBeenCalledWith([15.4909123, 73.8278456], 17, expect.anything()))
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
    expect(screen.getByText(/no spot chosen yet/i)).toBeInTheDocument()
  })
})
