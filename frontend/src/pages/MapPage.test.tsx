import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApiState } from '../lib/api'
import { CATEGORIES, mockFetch, page, summary, USER } from '../test/helpers'
import { fakeMap, panMap, resetMap } from '../test/mockLeaflet'
import { renderApp } from '../test/renderApp'

vi.mock('react-leaflet', async () => (await import('../test/mockLeaflet')).reactLeafletMock)

beforeEach(() => {
  resetMap()
  resetApiState()
  document.cookie = 'csrftoken=test-csrf; path=/'
})
afterEach(() => vi.unstubAllGlobals())

const pin = (overrides: Record<string, unknown> = {}) => ({
  id: 5,
  title: 'Deep pothole',
  latitude: 15.49,
  longitude: 73.83,
  category: 'pothole',
  status: 'PENDING',
  ...overrides,
})

interface Options {
  extent?: (url: string) => { status: number; body?: unknown }
  markers?: (url: string) => { status: number; body?: unknown }
  nearby?: (url: string) => { status: number; body?: unknown }
}

function backend(options: Options = {}) {
  return mockFetch((url) => {
    if (url === '/api/auth/refresh/') return { status: 401 }
    if (url === '/api/categories/') return { status: 200, body: CATEGORIES }
    if (url.startsWith('/api/reports/map/extent/'))
      return (options.extent ?? (() => ({ status: 200, body: { count: 0, bbox: null } })))(url)
    if (url.startsWith('/api/reports/map/'))
      return (options.markers ?? (() => ({ status: 200, body: { count: 1, truncated: false, results: [pin()] } })))(url)
    if (url.startsWith('/api/reports/nearby/'))
      return (options.nearby ?? (() => ({ status: 200, body: page([]) })))(url)
    if (url === '/api/auth/me/') return { status: 200, body: USER }
    throw new Error(`Unexpected request ${url}`)
  })
}

const mapCalls = (calls: { url: string }[]) =>
  calls.filter((c) => c.url.startsWith('/api/reports/map/?')).map((c) => new URL(c.url, 'http://x').searchParams)
const nearbyCalls = (calls: { url: string }[]) =>
  calls.filter((c) => c.url.startsWith('/api/reports/nearby/')).map((c) => new URL(c.url, 'http://x').searchParams)

function allowLocation(latitude = 15.4909, longitude = 73.8278) {
  vi.stubGlobal('navigator', {
    ...navigator,
    geolocation: {
      getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude, longitude } } as GeolocationPosition),
    },
  })
}

describe('Map page', () => {
  it('asks for the pins inside the visible box and draws them', async () => {
    const calls = backend({
      markers: () => ({
        status: 200,
        body: {
          count: 2,
          truncated: false,
          results: [pin(), pin({ id: 6, title: 'Garbage heap', status: 'RESOLVED' })],
        },
      }),
    })
    renderApp('/map')
    expect(await screen.findByText('2 reports in this view')).toBeInTheDocument()
    expect(screen.getAllByTestId('marker')).toHaveLength(2)
    const [first] = mapCalls(calls)
    expect(first.get('bbox')).toBe('73.800000,15.470000,73.850000,15.520000') // west,south,east,north
    expect(first.has('category')).toBe(false)
  })

  it('opens a popup with a link to the report', async () => {
    backend()
    renderApp('/map')
    const popup = await screen.findByTestId('popup')
    expect(within(popup).getByText('Deep pothole')).toBeInTheDocument()
    expect(within(popup).getByText('Pending')).toBeInTheDocument()
    expect(within(popup).getByText('Pothole')).toBeInTheDocument() // slug turned into the category name
    expect(within(popup).getByRole('link', { name: 'View report' })).toHaveAttribute('href', '/reports/5')
  })

  it('highlights the pin whose popup is open, and only that one', async () => {
    backend({
      markers: () => ({
        status: 200,
        body: { count: 2, truncated: false, results: [pin(), pin({ id: 6, title: 'Garbage heap', latitude: 15.495 })] },
      }),
    })
    renderApp('/map')
    const user = userEvent.setup()
    await screen.findByText('2 reports in this view')
    const [first, second] = screen.getAllByTestId('marker')
    expect(first.dataset.pin).not.toContain('pin--selected')

    await user.click(screen.getByRole('button', { name: 'test: open popup Deep pothole' }))
    expect(first.dataset.pin).toContain('pin--selected')
    expect(first.dataset.z).toBe('1000') // drawn above any pin it overlaps
    expect(second.dataset.pin).not.toContain('pin--selected')

    // opening another popup moves the highlight (Leaflet closes the first one at the same time)
    await user.click(screen.getByRole('button', { name: 'test: close popup Deep pothole' }))
    await user.click(screen.getByRole('button', { name: 'test: open popup Garbage heap' }))
    expect(first.dataset.pin).not.toContain('pin--selected')
    expect(second.dataset.pin).toContain('pin--selected')

    await user.click(screen.getByRole('button', { name: 'test: close popup Garbage heap' }))
    expect(second.dataset.pin).not.toContain('pin--selected')
  })

  it('a late "popup closed" from the old pin does not clear the new highlight', async () => {
    backend({
      markers: () => ({
        status: 200,
        body: { count: 2, truncated: false, results: [pin(), pin({ id: 6, title: 'Garbage heap', latitude: 15.495 })] },
      }),
    })
    renderApp('/map')
    const user = userEvent.setup()
    await screen.findByText('2 reports in this view')
    await user.click(screen.getByRole('button', { name: 'test: open popup Deep pothole' }))
    await user.click(screen.getByRole('button', { name: 'test: open popup Garbage heap' }))
    await user.click(screen.getByRole('button', { name: 'test: close popup Deep pothole' })) // Leaflet fires this after
    expect(screen.getAllByTestId('marker')[1].dataset.pin).toContain('pin--selected')
  })

  it('works for anonymous visitors without logging in', async () => {
    backend()
    renderApp('/map')
    expect(await screen.findByText('1 report in this view')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Log in' })).toBeInTheDocument()
  })

  it('asks again for the new box after the map is panned', async () => {
    const calls = backend()
    renderApp('/map')
    await screen.findByText('1 report in this view')
    panMap({ west: 74.0, south: 15.0, east: 74.1, north: 15.1 })
    await waitFor(() => expect(mapCalls(calls)).toHaveLength(2))
    expect(mapCalls(calls)[1].get('bbox')).toBe('74.000000,15.000000,74.100000,15.100000')
  })

  it('keeps showing the old pins while the next box loads, instead of flashing empty', async () => {
    backend()
    renderApp('/map')
    await screen.findByText('1 report in this view')
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    ) // the next answer never arrives
    panMap({ west: 74.0, south: 15.0, east: 74.1, north: 15.1 })
    expect(await screen.findByText('Loading reports...')).toBeInTheDocument()
    expect(screen.getAllByTestId('marker')).toHaveLength(1)
  })

  it('sends one request for a quick series of pans', async () => {
    const calls = backend()
    renderApp('/map')
    await screen.findByText('1 report in this view')
    panMap({ west: 74.0, south: 15.0, east: 74.1, north: 15.1 })
    panMap({ west: 74.1, south: 15.0, east: 74.2, north: 15.1 })
    panMap({ west: 74.2, south: 15.0, east: 74.3, north: 15.1 })
    await waitFor(() => expect(mapCalls(calls)).toHaveLength(2))
    await new Promise((r) => setTimeout(r, 400))
    expect(mapCalls(calls)).toHaveLength(2) // the first view plus only the last pan
    expect(mapCalls(calls)[1].get('bbox')).toBe('74.200000,15.000000,74.300000,15.100000')
  })

  it('keeps coordinates legal when the map reports bounds past the edge of the world', async () => {
    fakeMap.bounds = { west: -200, south: -95, east: 200, north: 95 }
    const calls = backend()
    renderApp('/map')
    await screen.findByText('1 report in this view')
    expect(mapCalls(calls)[0].get('bbox')).toBe('-180.000000,-90.000000,180.000000,90.000000')
  })

  it('tells people to zoom in when the server says there are more pins', async () => {
    backend({ markers: () => ({ status: 200, body: { count: 500, truncated: true, results: [pin()] } }) })
    renderApp('/map')
    expect(await screen.findByText(/zoom in to see the rest/i)).toBeInTheDocument()
  })

  it('filters by category and status, and keeps the filters in the address', async () => {
    const calls = backend()
    renderApp('/map')
    const user = userEvent.setup()
    await screen.findByText('1 report in this view')
    await user.selectOptions(screen.getByLabelText('Category'), 'garbage')
    await user.selectOptions(screen.getByLabelText('Status'), 'RESOLVED')
    await waitFor(() => {
      const last = mapCalls(calls).at(-1)!
      expect(last.get('category')).toBe('garbage')
      expect(last.get('status')).toBe('RESOLVED')
    })
    expect(window.location.search).toContain('category=garbage')
    expect(window.location.search).toContain('status=RESOLVED')
  })

  it('starts with the filters from the address', async () => {
    const calls = backend()
    renderApp('/map?category=pothole&status=PENDING')
    await screen.findByText('1 report in this view')
    expect(screen.getByLabelText('Category')).toHaveValue('pothole')
    expect(mapCalls(calls)[0].get('category')).toBe('pothole')
    expect(mapCalls(calls)[0].get('status')).toBe('PENDING')
  })

  it('opens where a "see on the map" link points', async () => {
    backend()
    renderApp('/map?lat=15.5&lng=73.9&zoom=17')
    const map = await screen.findByTestId('map')
    expect(map).toHaveAttribute('data-center', '15.5,73.9')
    expect(map).toHaveAttribute('data-zoom', '17')
  })

  it('opens on Goa when the address has no place', async () => {
    backend()
    renderApp('/map')
    const map = await screen.findByTestId('map')
    expect(map).toHaveAttribute('data-center', '15.4909,73.8278')
  })

  it('opens fitted to where the reports are', async () => {
    const calls = backend({ extent: () => ({ status: 200, body: { count: 40, bbox: [77.5, 12.9, 77.7, 13.1] } }) })
    renderApp('/map')
    const map = await screen.findByTestId('map')
    expect(map).toHaveAttribute('data-bounds', '[[12.9,77.5],[13.1,77.7]]') // Leaflet wants [[south,west],[north,east]]
    expect(map).not.toHaveAttribute('data-center')
    expect(await screen.findByText('1 report in this view')).toBeInTheDocument()
    expect(calls.filter((c) => c.url.startsWith('/api/reports/map/extent/'))).toHaveLength(1)
  })

  it('asks where the reports are using the filters from the address', async () => {
    const calls = backend()
    renderApp('/map?category=garbage&status=RESOLVED')
    await screen.findByTestId('map')
    const url = calls.find((c) => c.url.startsWith('/api/reports/map/extent/'))!.url
    const params = new URL(url, 'http://x').searchParams
    expect(params.get('category')).toBe('garbage')
    expect(params.get('status')).toBe('RESOLVED')
  })

  it('does not move the map by itself when the filters change later', async () => {
    const calls = backend({ extent: () => ({ status: 200, body: { count: 1, bbox: [77.5, 12.9, 77.7, 13.1] } }) })
    renderApp('/map')
    const user = userEvent.setup()
    await screen.findByText('1 report in this view')
    await user.selectOptions(screen.getByLabelText('Category'), 'garbage')
    await waitFor(() => expect(mapCalls(calls).at(-1)!.get('category')).toBe('garbage'))
    expect(calls.filter((c) => c.url.startsWith('/api/reports/map/extent/'))).toHaveLength(1)
  })

  it('opens on Goa when there are no reports yet', async () => {
    backend({ extent: () => ({ status: 200, body: { count: 0, bbox: null } }) })
    renderApp('/map')
    const map = await screen.findByTestId('map')
    expect(map).toHaveAttribute('data-center', '15.4909,73.8278')
    expect(map).not.toHaveAttribute('data-bounds')
  })

  it('opens on Goa when the answer makes no sense', async () => {
    backend({ extent: () => ({ status: 200, body: { count: 1, bbox: [10, 10, 5, 5] } }) })
    renderApp('/map')
    expect(await screen.findByTestId('map')).toHaveAttribute('data-center', '15.4909,73.8278')
  })

  it('opens on Goa when the request fails', async () => {
    backend({ extent: () => ({ status: 500 }) })
    renderApp('/map')
    expect(await screen.findByTestId('map')).toHaveAttribute('data-center', '15.4909,73.8278')
  })

  it('does not ask where the reports are when the address already has a place', async () => {
    const calls = backend()
    renderApp('/map?lat=15.5&lng=73.9&zoom=17')
    await screen.findByTestId('map')
    expect(calls.some((c) => c.url.startsWith('/api/reports/map/extent/'))).toBe(false)
  })

  it('shows a short message instead of a wrong map while it finds the reports', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    ) // nothing ever answers
    renderApp('/map')
    expect(await screen.findByText('Finding reports...')).toBeInTheDocument()
    expect(screen.queryByTestId('map')).not.toBeInTheDocument()
  })

  it('says so when the pins cannot be loaded', async () => {
    backend({ markers: () => ({ status: 500 }) })
    renderApp('/map')
    expect(await screen.findByText(/could not load reports/i)).toBeInTheDocument()
    expect(screen.queryByTestId('marker')).not.toBeInTheDocument()
  })

  it('has a Map link in the navbar', async () => {
    backend()
    renderApp('/')
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Map' })).toHaveAttribute('href', '/map')
  })
})

describe('Reports near me', () => {
  it('lists nearby reports, nearest first, with distances', async () => {
    allowLocation()
    const calls = backend({
      nearby: () => ({
        status: 200,
        body: page(
          [
            { ...summary({ id: 5, title: 'Deep pothole' }), distance_m: 0 },
            { ...summary({ id: 6, title: 'Garbage heap' }), distance_m: 511 },
            { ...summary({ id: 7, title: 'Far away leak' }), distance_m: 1234 },
          ],
          3,
        ),
      }),
    })
    renderApp('/map')
    const user = userEvent.setup()
    await screen.findByText('1 report in this view')
    await user.click(screen.getByRole('button', { name: 'Reports near me' }))

    expect(await screen.findByRole('heading', { name: '3 reports within 1 km' })).toBeInTheDocument()
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Deep pothole')
    expect(items[0]).toHaveTextContent('0 m away')
    expect(items[1]).toHaveTextContent('511 m away')
    expect(items[2]).toHaveTextContent('1.2 km away')

    const [call] = nearbyCalls(calls)
    expect(call.get('lat')).toBe('15.4909')
    expect(call.get('lng')).toBe('73.8278')
    expect(call.get('radius')).toBe('1000')
    expect(screen.getByTestId('radius-circle')).toHaveAttribute('data-radius', '1000')
    expect(fakeMap.flyTo).toHaveBeenCalledWith([15.4909, 73.8278], 15, expect.anything())
  })

  it('asks again when the distance changes, and zooms to fit', async () => {
    allowLocation()
    const calls = backend()
    renderApp('/map')
    const user = userEvent.setup()
    await screen.findByText('1 report in this view')
    await user.click(screen.getByRole('button', { name: 'Reports near me' }))
    await user.selectOptions(await screen.findByLabelText('Distance'), '5000')
    await waitFor(() => expect(nearbyCalls(calls)).toHaveLength(2))
    expect(nearbyCalls(calls)[1].get('radius')).toBe('5000')
    expect(screen.getByTestId('radius-circle')).toHaveAttribute('data-radius', '5000')
    expect(fakeMap.flyTo).toHaveBeenLastCalledWith([15.4909, 73.8278], 13, expect.anything())
  })

  it('passes the filters on to the nearby search', async () => {
    allowLocation()
    const calls = backend()
    renderApp('/map?category=garbage')
    const user = userEvent.setup()
    await screen.findByText('1 report in this view')
    await user.click(screen.getByRole('button', { name: 'Reports near me' }))
    await waitFor(() => expect(nearbyCalls(calls)).toHaveLength(1))
    expect(nearbyCalls(calls)[0].get('category')).toBe('garbage')
  })

  it('suggests a larger distance when nothing is near', async () => {
    allowLocation()
    backend()
    renderApp('/map')
    const user = userEvent.setup()
    await screen.findByText('1 report in this view')
    await user.click(screen.getByRole('button', { name: 'Reports near me' }))
    expect(await screen.findByText(/no reports within 1 km of you/i)).toBeInTheDocument()
  })

  it('goes back to the normal view when cleared', async () => {
    allowLocation()
    backend()
    renderApp('/map')
    const user = userEvent.setup()
    await screen.findByText('1 report in this view')
    await user.click(screen.getByRole('button', { name: 'Reports near me' }))
    await user.click(await screen.findByRole('button', { name: 'Clear near me' }))
    expect(screen.queryByTestId('radius-circle')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reports near me' })).toBeInTheDocument()
    expect(screen.getByText('1 report in this view')).toBeInTheDocument()
  })

  it('explains what to do when location permission is denied', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: {
        getCurrentPosition: (_ok: PositionCallback, fail: PositionErrorCallback) =>
          fail({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError),
      },
    })
    const calls = backend()
    renderApp('/map')
    const user = userEvent.setup()
    await screen.findByText('1 report in this view')
    await user.click(screen.getByRole('button', { name: 'Reports near me' }))
    expect(await screen.findByRole('status')).toHaveTextContent(/permission was denied/i)
    expect(nearbyCalls(calls)).toHaveLength(0)
  })

  it('shows the server message when the nearby search fails', async () => {
    allowLocation()
    backend({
      nearby: () => ({ status: 400, body: { radius: ['Ensure this value is less than or equal to 20000.'] } }),
    })
    renderApp('/map')
    const user = userEvent.setup()
    await screen.findByText('1 report in this view')
    await user.click(screen.getByRole('button', { name: 'Reports near me' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
