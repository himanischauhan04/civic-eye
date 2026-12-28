import { Marker } from 'react-leaflet'
import { statusPin } from '../lib/pins'
import type { ReportStatus } from '../types'
import { MapBase } from './MapBase'

/** A small frozen map showing one report. Use the `key` prop to force a fresh map for another report. */
export function MiniMap({
  latitude,
  longitude,
  status,
  title,
}: {
  latitude: number
  longitude: number
  status: ReportStatus
  title: string
}) {
  return (
    <div className="relative isolate h-52 overflow-hidden rounded-lg border border-slate-200">
      <MapBase latitude={latitude} longitude={longitude} zoom={16} fixed label={`Map showing where "${title}" is`}>
        <Marker position={[latitude, longitude]} icon={statusPin(status)} interactive={false} keyboard={false} />
      </MapBase>
    </div>
  )
}
