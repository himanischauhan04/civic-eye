import type { ReactNode } from 'react'
import { CityMap } from './CityMap'

/**
 * Full-width hero background, from back to front:
 *  1. a drawn city map (always works, no file needed)
 *  2. your own photo at /hero-bg.jpg if you add one to the public/ folder (it simply does not
 *     paint when the file is missing)
 *  3. a dark overlay so white text stays readable on top of any photo
 */
export function Backdrop({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`scale-light relative isolate overflow-hidden bg-[#07121f] text-white ${className}`}
      style={{ backgroundColor: '#07121f' }}
    >
      <CityMap className="absolute inset-0 -z-30 h-full w-full" />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-20 bg-cover bg-center"
        style={{ backgroundImage: "url('/hero-bg.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-linear-to-r from-ink-950/95 via-ink-950/70 to-ink-950/40 sm:via-ink-950/60"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-linear-to-t from-ink-950 to-transparent"
      />
      {children}
    </div>
  )
}
