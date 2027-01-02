import { Fragment } from 'react'
import { useI18n } from '../i18n/context'
import { tilt } from '../lib/motion'

const PINS = [
  { left: '28%', top: '30%', delay: '0s', label: 'home.pin.road' },
  { left: '70%', top: '46%', delay: '-1s', label: 'home.pin.light' },
  { left: '42%', top: '76%', delay: '-2s', label: 'home.pin.waste' },
] as const

/** A small tilted city map with teal pins. Pure CSS 3D and SVG, hidden from screen readers. */
export function CivicMapCard() {
  const { t } = useI18n()
  return (
    <div aria-hidden="true" className="map3d" {...tilt}>
      <div className="map3d-tilt">
      <div className="map3d-plane">
        <svg viewBox="0 0 200 200" className="map3d-land" style={{ background: 'var(--map-land)' }}>
          <path d="M14 112h58v40H14zM132 16h52v48h-52z" fill="var(--map-park)" />
          <path d="M0 96h200M88 0v200M0 168l200-34M152 74v126" stroke="var(--map-road)" strokeWidth="9" fill="none" />
          <path d="M0 40h88M122 0v96" stroke="var(--map-road)" strokeWidth="4" fill="none" />
        </svg>
        {PINS.map(({ left, top, delay, label }) => (
          <Fragment key={label}>
            <span className="map3d-ring" style={{ left, top, animationDelay: delay }} />
            <span className="map3d-pin" style={{ left, top }}>
              <span className="map3d-head" style={{ animationDelay: delay }} />
              <span className="map3d-tip">{t(label)}</span>
            </span>
          </Fragment>
        ))}
      </div>
      </div>
    </div>
  )
}
