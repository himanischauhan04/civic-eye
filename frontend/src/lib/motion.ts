import type { PointerEvent } from 'react'

export const motionOK = () => window.matchMedia?.('(prefers-reduced-motion: no-preference)')?.matches === true

/** Mouse-only tilt: writes --rx and --ry on the element, so React never re-renders while the pointer moves. */
export const tilt = {
  onPointerMove(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== 'mouse' || !motionOK()) return
    const box = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - box.left) / box.width - 0.5
    const y = (e.clientY - box.top) / box.height - 0.5
    e.currentTarget.style.setProperty('--rx', `${(-y * 16).toFixed(1)}deg`)
    e.currentTarget.style.setProperty('--ry', `${(x * 20).toFixed(1)}deg`)
  },
  onPointerLeave(e: PointerEvent<HTMLElement>) {
    e.currentTarget.style.removeProperty('--rx')
    e.currentTarget.style.removeProperty('--ry')
  },
}
