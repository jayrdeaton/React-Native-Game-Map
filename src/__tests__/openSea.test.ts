import type { StyleSpecification } from '@maplibre/maplibre-react-native'
import type { Feature, MultiPolygon } from 'geojson'

import { GROUNDS, groundStyle } from '../ground'
import { OPEN_SEA, openSeaSource } from '../openSea'
import { fallbackStyle } from '../useMapStyle'

const sea = ((openSeaSource() as { data: unknown }).data as Feature<MultiPolygon>).geometry
const boxes = sea.coordinates.map(([[[west, south], , [east, north]]]) => ({ west, south, east, north }))
const isSea = (lon: number, lat: number) => boxes.filter((box) => lon > box.west && lon < box.east && lat > box.south && lat < box.north).length

describe('the open sea', () => {
  it('is boxes that never overlap, which would cut out what they share, in one tile at every zoom', () => {
    expect(openSeaSource()).toMatchObject({ type: 'geojson', maxzoom: 0, tolerance: 0 })
    for (const { west, south, east, north } of boxes) expect(east > west && north > south).toBe(true)
    // Every quarter degree in is the middle of one of the half-degree cells they're made of.
    const cells = new Set<string>()
    let count = 0
    for (const { west, south, east, north } of boxes) {
      for (let lon = west + 0.25; lon < east; lon += 0.5) for (let lat = south + 0.25; lat < north; lat += 0.5, count++) cells.add(`${lon},${lat}`)
    }
    expect(cells.size).toBe(count)
  })

  it('covers the oceans, across the 180th meridian too', () => {
    const oceans: [number, number][] = [[-140.1, 30.1], [-40.1, 30.1], [80.1, -20.1], [-179.9, 40.1], [179.9, 40.1], [-120.1, -60.1], [-0.1, 75.1], [-90.1, 25.1]] // prettier-ignore
    expect(oceans.map(([lon, lat]) => isSea(lon, lat))).toEqual(oceans.map(() => 1))
  })

  // A globe's cap is filled from what reaches the edge of the map's tiles, at 85.05 degrees.
  it('reaches past the top of the map all the way round, so the pole has it too', () => {
    const top = boxes.filter((box) => box.north > 85.06)
    expect(top.reduce((sum, box) => sum + box.east - box.west, 0)).toBe(360)
  })

  it('keeps off the land, its coasts and its small islands', () => {
    const land: [number, number][] = [[-74, 40.7], [-0.1, 51.5], [139.7, 35.7], [151.2, -33.9], [18.4, -33.9], [-157.8, 21.3], [-25.7, 37.7], [178.4, -18.1], [73.5, 4.2], [-61, 14], [-90.3, -0.7], [-59, -51.7], [-21.9, 64.1], [-149.6, -17.5], [0, -80], [-87.6, 41.9]] // prettier-ignore
    expect(land.map(([lon, lat]) => isSea(lon, lat))).toEqual(land.map(() => 0))
  })

  it("is in the water's own color in both grounds, and none offline", () => {
    const style = { version: 8, sources: { openmaptiles: { type: 'vector', url: 'x' } }, layers: [{ id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': '#222' } }] } as unknown as StyleSpecification
    for (const ground of [GROUNDS.vivid, GROUNDS.muted]) {
      const painted = groundStyle(style, ground)
      expect(painted.layers.find((layer) => layer.id === OPEN_SEA)).toMatchObject({ type: 'fill', source: OPEN_SEA, paint: { 'fill-color': ground.water, 'fill-antialias': false } })
      // The same source for both, so going from one to the other is only a color.
      expect(painted.sources[OPEN_SEA]).toBe(openSeaSource())
    }
    expect(groundStyle(fallbackStyle('#fff'), GROUNDS.vivid).sources).toEqual({})
  })
})
