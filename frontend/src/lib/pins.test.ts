import { describe, expect, it } from 'vitest'
import { statusPin } from './pins'

describe('statusPin', () => {
  it('draws the selected pin bigger and marks it, in the same status colour', () => {
    const normal = statusPin('IN_PROGRESS')
    const selected = statusPin('IN_PROGRESS', true)
    expect(normal.options.html).toContain('pin--IN_PROGRESS')
    expect(normal.options.html).not.toContain('pin--selected')
    expect(selected.options.html).toContain('pin--IN_PROGRESS')
    expect(selected.options.html).toContain('pin--selected')
    expect(selected.options.iconSize).toEqual([32, 32])
    expect(normal.options.iconSize).toEqual([22, 22])
  })

  it('keeps the tip of the pin on the spot at both sizes', () => {
    for (const selected of [false, true]) {
      const { iconSize, iconAnchor } = statusPin('PENDING', selected).options as {
        iconSize: [number, number]
        iconAnchor: [number, number]
      }
      expect(iconAnchor[0]).toBe(iconSize[0] / 2) // centred horizontally
      expect(iconAnchor[1]).toBeGreaterThan(iconSize[1]) // the tip sticks out below the square
    }
  })

  it('reuses icons instead of building a new one for every pin', () => {
    expect(statusPin('PENDING')).toBe(statusPin('PENDING'))
    expect(statusPin('PENDING', true)).toBe(statusPin('PENDING', true))
  })
})
