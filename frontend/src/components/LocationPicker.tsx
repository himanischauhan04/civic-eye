import type { Marker as LeafletMarker } from 'leaflet'
import { useEffect } from 'react'
import { Marker, useMap, useMapEvents } from 'react-leaflet'
import { pickerPin } from '../lib/pins'
import { MapBase } from './MapBase'

export interface Point {
  latitude: number
  longitude: number
}

/** Listens for clicks on the map. Renders nothing itself. */
function ClickToPlace({ onPick }: { onPick: (p: Point) => void }) {
  useMapEvents({
    click: (event) => onPick({ latitude: event.latlng.lat, longitude: event.latlng.lng }),
  })
  return null
}

/** Moves the view when `focus` changes (for example after "Use my current location"). */
function FlyTo({ focus }: { focus: Point | null }) {
  const map = useMap()
  useEffect(() => {
    if (focus) map.flyTo([focus.latitude, focus.longitude], Math.max(map.getZoom(), 17), { duration: 0.8 })
  }, [focus, map])
  return null
}

interface Props {
  value: Point | null
  onChange: (point: Point) => void
  /** Set this to a new object to make the map fly there. */
  focus: Point | null
  invalid?: boolean
}

/** A map where one click drops a draggable pin. The pin's position is the report's location. */
export function LocationPicker({ value, onChange, focus, invalid = false }: Props) {
  return (
    <div
      className={`relative isolate h-72 overflow-hidden rounded-xl border sm:h-96 ${invalid ? 'border-red-500' : 'border-slate-300'}`}
    >
      <MapBase label="Map: click to choose where the problem is">
        <ClickToPlace onPick={onChange} />
        <FlyTo focus={focus} />
        {value && (
          <Marker
            position={[value.latitude, value.longitude]}
            icon={pickerPin}
            draggable
            eventHandlers={{
              dragend: (event) => {
                const { lat, lng } = (event.target as LeafletMarker).getLatLng()
                onChange({ latitude: lat, longitude: lng })
              },
            }}
          />
        )}
      </MapBase>
    </div>
  )
}
