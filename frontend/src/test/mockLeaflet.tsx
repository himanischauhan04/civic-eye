/**
 * A stand-in for react-leaflet in tests. Real Leaflet needs a browser that can measure and draw; jsdom cannot.
 * Instead, each piece renders a plain element we can inspect, and the helpers below "do things to the map":
 * click it, pan it. The real map is checked separately in a real browser (see DEVELOPMENT_LOG.md).
 *
 * Use it with:  vi.mock('react-leaflet', async () => (await import('../test/mockLeaflet')).reactLeafletMock)
 */
import { act, type ReactNode } from 'react'
import { vi } from 'vitest'

type Handler = (event?: unknown) => void
const handlers: Record<string, Handler | undefined> = {}

export const fakeMap = {
  bounds: { west: 73.8, south: 15.47, east: 73.85, north: 15.52 },
  getBounds() {
    const b = fakeMap.bounds
    return { getWest: () => b.west, getSouth: () => b.south, getEast: () => b.east, getNorth: () => b.north }
  },
  getZoom: () => 13,
  flyTo: vi.fn(),
}

/** Call in beforeEach. */
export function resetMap() {
  for (const key of Object.keys(handlers)) delete handlers[key]
  fakeMap.bounds = { west: 73.8, south: 15.47, east: 73.85, north: 15.52 }
  fakeMap.flyTo.mockClear()
}

export function clickMap(latitude: number, longitude: number) {
  act(() => handlers.click?.({ latlng: { lat: latitude, lng: longitude } }))
}

/** Pretend the person panned: set the new visible box, then fire Leaflet's "moveend". */
export function panMap(bounds: typeof fakeMap.bounds) {
  fakeMap.bounds = bounds
  act(() => handlers.moveend?.())
}

interface MarkerProps {
  position: [number, number]
  title?: string
  draggable?: boolean
  children?: ReactNode
  icon?: { options: { html?: string } }
  zIndexOffset?: number
  eventHandlers?: { dragend?: (e: unknown) => void; popupopen?: () => void; popupclose?: () => void }
}

export const reactLeafletMock = {
  MapContainer: ({
    center,
    zoom,
    bounds,
    children,
  }: {
    center?: [number, number]
    zoom?: number
    bounds?: unknown
    children?: ReactNode
  }) => (
    <div
      data-testid="map"
      data-center={center?.join(',')}
      data-zoom={zoom}
      data-bounds={bounds ? JSON.stringify(bounds) : undefined}
    >
      {children}
    </div>
  ),
  TileLayer: () => null,
  Popup: ({ children }: { children?: ReactNode }) => <div data-testid="popup">{children}</div>,
  Circle: ({ radius }: { radius: number }) => <div data-testid="radius-circle" data-radius={radius} />,
  Marker: ({ position, title, draggable, children, eventHandlers, icon, zIndexOffset }: MarkerProps) => (
    <div
      data-testid="marker"
      data-lat={position[0]}
      data-lng={position[1]}
      data-title={title}
      data-pin={icon?.options.html}
      data-z={zIndexOffset}
    >
      {children}
      {eventHandlers?.popupopen && (
        <>
          <button type="button" onClick={() => eventHandlers.popupopen?.()}>
            test: open popup {title}
          </button>
          <button type="button" onClick={() => eventHandlers.popupclose?.()}>
            test: close popup {title}
          </button>
        </>
      )}
      {draggable && (
        <button
          type="button"
          onClick={() =>
            eventHandlers?.dragend?.({ target: { getLatLng: () => ({ lat: position[0] + 0.001, lng: position[1] }) } })
          }
        >
          test: drag the pin north
        </button>
      )}
    </div>
  ),
  useMap: () => fakeMap,
  useMapEvents: (map: Record<string, Handler>) => {
    Object.assign(handlers, map)
    return fakeMap
  },
}
