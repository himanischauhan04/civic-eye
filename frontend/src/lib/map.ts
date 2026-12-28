/** Map settings and small pure helpers. Nothing here needs a browser, so all of it is easy to test. */

/** Goa. The map opens here when we do not know where the person is. */
export const DEFAULT_CENTER = { latitude: 15.4909, longitude: 73.8278 }
export const DEFAULT_ZOOM = 13

/**
 * Where the map pictures come from. The public OpenStreetMap server is fine for development and a small
 * launch, but its usage policy forbids heavy use. Before real traffic, set VITE_TILE_URL (and the matching
 * VITE_TILE_ATTRIBUTION) to a provider such as MapTiler or Stadia. No code change is needed.
 */
export const TILE_URL = import.meta.env.VITE_TILE_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
export const TILE_ATTRIBUTION =
  import.meta.env.VITE_TILE_ATTRIBUTION ??
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

/** The choices for "reports near me", in metres. The backend accepts 1 to 20000. */
export const RADIUS_OPTIONS = [
  { value: 500, label: '500 m' },
  { value: 1000, label: '1 km' },
  { value: 5000, label: '5 km' },
  { value: 20000, label: '20 km' },
]
export const DEFAULT_RADIUS = 1000

/** The map zoom that fits a circle of this radius on a normal screen. */
export function zoomForRadius(radius: number): number {
  if (radius <= 500) return 16
  if (radius <= 1000) return 15
  if (radius <= 5000) return 13
  return 11
}

export interface Bounds {
  west: number
  south: number
  east: number
  north: number
}

/**
 * Turns the visible rectangle into the backend's bbox text "minLng,minLat,maxLng,maxLat".
 *
 * The backend refuses coordinates outside the real world (-180..180, -90..90). A map that is zoomed far out,
 * or dragged past the edge, can report values beyond that, so we squeeze them back in.
 * Returns null when nothing sensible is left (for example the view is entirely past the edge).
 */
export function toBBox({ west, south, east, north }: Bounds): string | null {
  const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value))
  const minLng = clamp(west, 180)
  const maxLng = clamp(east, 180)
  const minLat = clamp(south, 90)
  const maxLat = clamp(north, 90)
  if (![minLng, maxLng, minLat, maxLat].every(Number.isFinite)) return null
  if (minLng >= maxLng || minLat >= maxLat) return null
  // 6 decimals is about 10 cm: plenty, and it keeps the address short and stable.
  return [minLng, minLat, maxLng, maxLat].map((n) => n.toFixed(6)).join(',')
}

export function formatDistance(metres: number): string {
  if (metres < 1000) return `${Math.round(metres)} m`
  const km = metres / 1000
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`
}

export interface View {
  latitude: number
  longitude: number
  zoom: number
}

/** Reads ?lat=..&lng=..&zoom=.. (used by "see on the map" links). Returns null if missing or nonsense. */
export function viewFromParams(params: URLSearchParams): View | null {
  const raw = {
    lat: params.get('lat'),
    lng: params.get('lng'),
    zoom: params.get('zoom'),
  }
  if (raw.lat === null || raw.lng === null) return null
  const latitude = Number(raw.lat)
  const longitude = Number(raw.lng)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
  const zoom = Number(raw.zoom)
  return {
    latitude,
    longitude,
    zoom: Number.isFinite(zoom) && zoom >= 3 && zoom <= 19 ? Math.round(zoom) : 16,
  }
}

/** Turns the server's [west, south, east, north] into Leaflet's [[south, west], [north, east]]. Null if it makes no sense. */
export function boxToBounds(box: number[] | null | undefined): [[number, number], [number, number]] | null {
  if (!box || box.length !== 4 || !box.every(Number.isFinite)) return null
  const [west, south, east, north] = box
  if (west >= east || south >= north) return null
  if (Math.abs(west) > 180 || Math.abs(east) > 180 || Math.abs(south) > 90 || Math.abs(north) > 90) return null
  return [
    [south, west],
    [north, east],
  ]
}
