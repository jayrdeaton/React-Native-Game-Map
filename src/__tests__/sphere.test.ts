import { clampLatToMap, fitsOnMap, labelPoint, OVERLAY_LAT_LIMIT, placementMatrix, placeShape, prepareShape, scaleAbout, toLonLat, toVector, unwrapGeometry, unwrapLon, type Vec3 } from '../geo/sphere'
import type { GeoPolygon, LonLat } from '../geo/types'

const angleBetween = (a: number[], b: number[]) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))

// A square `size` degrees across centered on (lon, lat).
function square(lon: number, lat: number, size: number): GeoPolygon {
  const h = size / 2
  return {
    type: 'Polygon',
    coordinates: [
      [
        [lon - h, lat - h],
        [lon + h, lat - h],
        [lon + h, lat + h],
        [lon - h, lat + h],
        [lon - h, lat - h]
      ]
    ]
  }
}

describe('scaleAbout', () => {
  it('moves a point along its great circle from the middle, its angle times the scale', () => {
    const c = toVector(10, 20)
    const p = toVector(14, 23)
    const scaled = scaleAbout(c, p[0], p[1], p[2], 2)
    expect(angleBetween(c, scaled)).toBeCloseTo(2 * angleBetween(c, p), 9)
    // On the same great circle, the same side of the middle: halving it again lands back on p.
    const back = scaleAbout(c, scaled[0], scaled[1], scaled[2], 0.5)
    expect(toLonLat(back)[0]).toBeCloseTo(14, 6)
    expect(toLonLat(back)[1]).toBeCloseTo(23, 6)
  })

  it('leaves the middle itself where it is', () => {
    const c = toVector(10, 20)
    expect(scaleAbout(c, c[0], c[1], c[2], 3)).toEqual(c)
  })
})

describe('placeShape with a scale', () => {
  const shape = prepareShape(square(0, 0, 2))

  it('is the same as no scale at a scale of 1', () => {
    expect(placeShape(shape, [30, 10], 0.3, 1)).toEqual(placeShape(shape, [30, 10], 0.3))
  })

  it('makes a piece twice as wide at a scale of 2, and half at a half', () => {
    const span = (scale: number) => {
      const lons = placeShape(shape, [0, 0], 0, scale)[0][0].map(([lon]) => lon)
      return Math.max(...lons) - Math.min(...lons)
    }
    expect(span(2)).toBeCloseTo(4, 1)
    expect(span(0.5)).toBeCloseTo(1, 2)
  })
})

// From HowBig's sphere tests, the ones on made-up shapes. Its tests on real places (Texas, Russia and Antarctica kept at
// their true area, their middles, how far toward a pole they go) come here with HowBig's move onto the package, with
// the outlines they need.
describe('placeShape', () => {
  it('keeps north up when moving east, west, north or south', () => {
    // A point due north of where the shape was is due north of where it goes.
    const from: LonLat = [10, 20]
    const north = toVector(10, 23)
    for (const to of [
      [60, 20],
      [10, 55],
      [-120, -35]
    ] as LonLat[]) {
      const m = placementMatrix(from, to, 0)
      const moved: Vec3 = [m[0] * north[0] + m[1] * north[1] + m[2] * north[2], m[3] * north[0] + m[4] * north[1] + m[5] * north[2], m[6] * north[0] + m[7] * north[1] + m[8] * north[2]]
      const [lon, lat] = toLonLat(moved)
      expect(lon).toBeCloseTo(to[0], 9)
      expect(lat).toBeCloseTo(to[1] + 3, 9)
    }
  })

  it('turns clockwise as seen on the map', () => {
    // A quarter turn clockwise takes the north side of a square to its east side.
    const shape = prepareShape(square(0, 0, 4))
    const [[ring]] = placeShape(shape, [0, 0], Math.PI / 2)
    const northMiddle = [(ring[2][0] + ring[3][0]) / 2, (ring[2][1] + ring[3][1]) / 2]
    expect(northMiddle[0]).toBeCloseTo(2, 2)
    expect(northMiddle[1]).toBeCloseTo(0, 2)
  })

  it('keeps a shape in one piece across the antimeridian', () => {
    const [[ring]] = placeShape(prepareShape(square(0, 0, 10)), [178, 0], 0)
    const lons = ring.map(([lon]) => lon)
    expect(Math.max(...lons) - Math.min(...lons)).toBeCloseTo(10, 4)
    expect(Math.max(...lons)).toBeGreaterThan(180)
  })
})

describe('unwrapGeometry', () => {
  it('leaves a ring winding round a pole as it is', () => {
    // A band round the South Pole, the way Natural Earth's 110m Antarctica was drawn.
    const band = [
      [-180, -70],
      [-90, -72],
      [0, -70],
      [90, -72],
      [180, -70],
      [180, -90],
      [-180, -90],
      [-180, -70]
    ]
    expect(unwrapGeometry({ type: 'Polygon', coordinates: [band] })).toEqual([[band]])
  })

  it('keeps a longitude within 180° of another', () => {
    expect(unwrapLon(-170, 175)).toBe(190)
    expect(unwrapLon(170, -175)).toBe(-190)
    expect(unwrapLon(20, 30)).toBe(20)
  })
})

describe('clampLatToMap', () => {
  it('leaves a shape that fits alone', () => {
    expect(clampLatToMap(prepareShape(square(0, 30, 10)), 50, 0)).toBe(50)
  })

  it('stops a shape before any part of it goes past the top of the map', () => {
    const shape = prepareShape(square(0, 30, 10))
    const lat = clampLatToMap(shape, 84, 0)
    expect(lat).toBeLessThan(84)
    expect(fitsOnMap(shape, lat, 0)).toBe(true)
    const lats = placeShape(shape, [0, lat], 0).flatMap((polygon) => polygon[0].map(([, pointLat]) => pointLat))
    expect(Math.max(...lats)).toBeLessThanOrEqual(OVERLAY_LAT_LIMIT)
    expect(Math.max(...lats)).toBeGreaterThan(OVERLAY_LAT_LIMIT - 0.1)
  })
})

describe('labelPoint', () => {
  it('puts the name in the largest part', () => {
    const point = labelPoint({
      type: 'MultiPolygon',
      coordinates: [square(0.5, 0.5, 1).coordinates as number[][][], square(15, 5, 10).coordinates as number[][][]]
    })
    expect(point[0]).toBeCloseTo(15, 0)
    expect(point[1]).toBeCloseTo(5, 0)
  })
})
