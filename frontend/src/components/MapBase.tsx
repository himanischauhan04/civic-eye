import 'leaflet/dist/leaflet.css'
import type { LatLngBoundsLiteral } from 'leaflet'
import type { ReactNode } from 'react'
import { MapContainer, TileLayer } from 'react-leaflet'
import { DEFAULT_CENTER, DEFAULT_ZOOM, TILE_ATTRIBUTION, TILE_URL } from '../lib/map'

// You cannot scroll past the edge of the world. This also stops the odd longitudes that cause bad requests.
const WORLD: LatLngBoundsLiteral = [
  [-85, -180],
  [85, 180],
]

interface Props {
  latitude?: number
  longitude?: number
  zoom?: number
  /** Open fitted to this box ([[south, west], [north, east]]). Takes the place of latitude, longitude and zoom. */
  fitBounds?: LatLngBoundsLiteral
  /** A frozen preview: no dragging or zooming. */
  fixed?: boolean
  label: string
  className?: string
  children?: ReactNode
}

/**
 * Every map in the app starts from this: the tile pictures, the attribution OpenStreetMap requires,
 * and the world limits. The centre and zoom are only the STARTING view; after that Leaflet owns the view,
 * and child components move it with useMap().
 */
export function MapBase({
  latitude = DEFAULT_CENTER.latitude,
  longitude = DEFAULT_CENTER.longitude,
  zoom = DEFAULT_ZOOM,
  fitBounds,
  fixed = false,
  label,
  className = '',
  children,
}: Props) {
  return (
    <div role="region" aria-label={label} className="size-full">
      <MapContainer
        {...(fitBounds
          ? { bounds: fitBounds, boundsOptions: { padding: [24, 24], maxZoom: 17 } }
          : { center: [latitude, longitude], zoom })}
        minZoom={3}
        maxBounds={WORLD}
        maxBoundsViscosity={1}
        scrollWheelZoom={!fixed}
        dragging={!fixed}
        touchZoom={!fixed}
        doubleClickZoom={!fixed}
        boxZoom={!fixed}
        keyboard={!fixed}
        zoomControl={!fixed}
        attributionControl
        className={`size-full ${className}`}
      >
        <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={19} />
        {children}
      </MapContainer>
    </div>
  )
}
