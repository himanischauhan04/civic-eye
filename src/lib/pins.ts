import L from 'leaflet'
import type { ReportStatus } from '../types'

// Leaflet's built-in marker pictures are found through file paths that bundlers like Vite break, so the pins
// are drawn with CSS instead (see .pin in index.css). Only fixed, known values go into the HTML below.
const cache = new Map<string, L.DivIcon>()

export function statusPin(status: ReportStatus): L.DivIcon {
  const key = `status:${status}`
  let icon = cache.get(key)
  if (!icon) {
    icon = L.divIcon({
      className: 'pin-wrap',
      html: `<span class="pin pin--${status}"></span>`,
      iconSize: [22, 22],
      iconAnchor: [11, 27], // the tip of the teardrop sits on the exact spot
      popupAnchor: [0, -26],
    })
    cache.set(key, icon)
  }
  return icon
}

export const pickerPin = L.divIcon({
  className: 'pin-wrap',
  html: '<span class="pin pin--picker"></span>',
  iconSize: [28, 28],
  iconAnchor: [14, 34],
})

export const youAreHere = L.divIcon({
  className: 'pin-wrap',
  html: '<span class="you-are-here"></span>',
  iconSize: [16, 16],
  iconAnchor: [8, 8],
})
