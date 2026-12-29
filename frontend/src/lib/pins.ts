import L from 'leaflet'
import type { ReportStatus } from '../types'

// Leaflet's built-in marker pictures are found through file paths that bundlers like Vite break, so the pins
// are drawn with CSS instead (see .pin in index.css). Only fixed, known values go into the HTML below.
const cache = new Map<string, L.DivIcon>()

/** `selected` is the pin whose popup is open: bigger, with a ring, so it stands out from its neighbours. */
export function statusPin(status: ReportStatus, selected = false): L.DivIcon {
  const key = `status:${status}:${selected}`
  let icon = cache.get(key)
  if (!icon) {
    const size = selected ? 32 : 22
    icon = L.divIcon({
      className: 'pin-wrap',
      html: `<span class="pin pin--${status}${selected ? ' pin--selected' : ''}"></span>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size + 5], // the tip of the teardrop sits on the exact spot
      popupAnchor: [0, -(size + 4)],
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
