import { describe, expect, it } from 'vitest'
import { boxToBounds, formatDistance, toBBox, viewFromParams, zoomForRadius } from './map'

describe('toBBox', () => {
  it('writes west,south,east,north with longitude first', () => {
    expect(toBBox({ west: 73.8, south: 15.47, east: 73.85, north: 15.52 })).toBe(
      '73.800000,15.470000,73.850000,15.520000',
    )
  })

  it('squeezes values from a zoomed-out or over-dragged map back into the real world', () => {
    expect(toBBox({ west: -400, south: -120, east: 400, north: 120 })).toBe(
      '-180.000000,-90.000000,180.000000,90.000000',
    )
    expect(toBBox({ west: 170, south: 10, east: 250, north: 20 })).toBe('170.000000,10.000000,180.000000,20.000000')
  })

  it('returns null when nothing sensible is left to ask for', () => {
    expect(toBBox({ west: 200, south: 10, east: 250, north: 20 })).toBeNull() // entirely past the edge
    expect(toBBox({ west: 10, south: 20, east: 10, north: 30 })).toBeNull() // no width
    expect(toBBox({ west: NaN, south: 10, east: 20, north: 30 })).toBeNull()
  })
})

describe('formatDistance', () => {
  it.each([
    [0, '0 m'],
    [511.4, '511 m'],
    [999, '999 m'],
    [1000, '1.0 km'],
    [1234, '1.2 km'],
    [12500, '13 km'],
  ])('%s metres is "%s"', (metres, text) => expect(formatDistance(metres)).toBe(text))
})

describe('zoomForRadius', () => {
  it('zooms out as the radius grows', () => {
    const zooms = [500, 1000, 5000, 20000].map(zoomForRadius)
    expect(zooms).toEqual([...zooms].sort((a, b) => b - a))
    expect(new Set(zooms).size).toBe(4)
  })
})

describe('viewFromParams', () => {
  const read = (query: string) => viewFromParams(new URLSearchParams(query))

  it('reads a view from the address', () => {
    expect(read('lat=15.49&lng=73.83&zoom=17')).toEqual({ latitude: 15.49, longitude: 73.83, zoom: 17 })
  })
  it('uses zoom 16 when zoom is missing or silly', () => {
    expect(read('lat=15.49&lng=73.83')?.zoom).toBe(16)
    expect(read('lat=15.49&lng=73.83&zoom=99')?.zoom).toBe(16)
  })
  it('ignores missing or impossible places', () => {
    expect(read('')).toBeNull()
    expect(read('lat=15')).toBeNull()
    expect(read('lat=abc&lng=73')).toBeNull()
    expect(read('lat=95&lng=73')).toBeNull()
    expect(read('lat=15&lng=200')).toBeNull()
  })
})

describe('boxToBounds', () => {
  it('swaps the server order into Leaflet order', () => {
    expect(boxToBounds([73.8, 15.4, 73.9, 15.5])).toEqual([
      [15.4, 73.8],
      [15.5, 73.9],
    ])
  })
  it('refuses boxes that make no sense', () => {
    expect(boxToBounds(null)).toBeNull()
    expect(boxToBounds([1, 2, 3])).toBeNull()
    expect(boxToBounds([10, 10, 5, 20])).toBeNull() // west is not left of east
    expect(boxToBounds([1, 20, 5, 10])).toBeNull()
    expect(boxToBounds([1, 2, NaN, 4])).toBeNull()
    expect(boxToBounds([-200, 0, 10, 10])).toBeNull()
  })
})
