import { useEffect, useState } from 'react'
import { motionOK } from '../lib/motion'

/** Counts from 0 to `value` once. With reduced motion it shows the value straight away. */
export function CountUp({ value, format }: { value: number; format: (n: number) => string | number }) {
  const [shown, setShown] = useState<number | null>(() => (value > 0 && motionOK() ? 0 : null)) // null = not animating

  useEffect(() => {
    if (value === 0 || !motionOK()) return
    const start = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const p = Math.min(Math.max((now - start) / 800, 0), 1)
      setShown(p < 1 ? Math.round(value * (1 - (1 - p) ** 3)) : null)
      if (p < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [value])

  if (shown === null) return <>{format(value)}</>
  return (
    <>
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </>
  )
}
