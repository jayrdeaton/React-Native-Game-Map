import type { StyleSpecification } from '@maplibre/maplibre-react-native'

import { canDrawNames, fallbackStyle, lastLabelsStart, withoutBoundaries, withoutLabels, withoutRivers, withoutRoads } from '../useMapStyle'

function style(layers: [id: string, type: string, sourceLayer?: string][]): StyleSpecification {
  return { version: 8, sources: {}, layers: layers.map(([id, type, sourceLayer]) => ({ id, type, source: 'tiles', ...(sourceLayer ? { 'source-layer': sourceLayer } : {}) })) } as unknown as StyleSpecification
}

describe('lastLabelsStart and withoutLabels', () => {
  // Dark names its water early, before roads and borders: what's drawn goes under the names at the end.
  const dark = style([
    ['background', 'background'],
    ['water', 'fill'],
    ['water_name', 'symbol'],
    ['roads', 'line'],
    ['borders', 'line'],
    ['place_city', 'symbol'],
    ['place_country', 'symbol']
  ])

  it('finds the start of the closing run of names', () => {
    expect(lastLabelsStart(dark)).toBe('place_city')
  })

  it('has no place for names in a style without them', () => {
    expect(lastLabelsStart(style([['background', 'background']]))).toBeUndefined()
  })

  it('drops every name layer and keeps the rest', () => {
    expect(withoutLabels(dark).layers.map((layer) => layer.id)).toEqual(['background', 'water', 'roads', 'borders'])
  })
})

describe('withoutBoundaries and withoutRoads', () => {
  const positron = style([
    ['background', 'background'],
    ['water', 'fill', 'water'],
    ['boundary_2', 'line', 'boundary'],
    ['boundary_3', 'line', 'boundary'],
    ['highway_major', 'line', 'transportation'],
    ['aeroway', 'fill', 'aeroway'],
    ['building', 'fill', 'building'],
    ['park', 'fill', 'park']
  ])

  it('drops the borders and keeps the coast', () => {
    expect(withoutBoundaries(positron).layers.map((layer) => layer.id)).toEqual(['background', 'water', 'highway_major', 'aeroway', 'building', 'park'])
  })

  it('drops roads, airports and buildings', () => {
    expect(withoutRoads(positron).layers.map((layer) => layer.id)).toEqual(['background', 'water', 'boundary_2', 'boundary_3', 'park'])
  })
})

describe('withoutRivers', () => {
  // OpenFreeMap's water layers as Positron and Dark have them, cut down.
  const POLYGONS = ['match', ['geometry-type'], ['MultiPolygon', 'Polygon'], true, false]
  const openFreeMap: StyleSpecification = {
    version: 8,
    sources: { openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#f2f2f2' } },
      { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', filter: POLYGONS as never },
      { id: 'lakes', type: 'fill', source: 'openmaptiles', 'source-layer': 'water' },
      { id: 'waterway', type: 'line', source: 'openmaptiles', 'source-layer': 'waterway' },
      { id: 'waterway_line_label', type: 'symbol', source: 'openmaptiles', 'source-layer': 'waterway' },
      { id: 'park', type: 'fill', source: 'openmaptiles', 'source-layer': 'park' }
    ]
  }
  const trimmed = withoutRivers(openFreeMap)
  const layer = (id: string) => trimmed.layers.find((each) => each.id === id)

  it('drops the river lines and their names', () => {
    expect(layer('waterway')).toBeUndefined()
    expect(layer('waterway_line_label')).toBeUndefined()
  })

  it("keeps the water but not the wide rivers' own", () => {
    expect(layer('water')).toMatchObject({ filter: ['all', POLYGONS, ['!=', ['get', 'class'], 'river']] })
    expect(layer('lakes')).toMatchObject({ filter: ['!=', ['get', 'class'], 'river'] })
  })

  it('leaves everything else as it is', () => {
    expect(layer('background')).toBe(openFreeMap.layers[0])
    expect(layer('park')).toBe(openFreeMap.layers[5])
    expect(trimmed.sources).toBe(openFreeMap.sources)
  })
})

describe('fallbackStyle', () => {
  it('is one color with nothing to draw names with', () => {
    const blank = fallbackStyle('#123456')
    expect(blank.layers).toEqual([{ id: 'background', type: 'background', paint: { 'background-color': '#123456' } }])
    expect(canDrawNames(blank)).toBe(false)
    expect(canDrawNames({ ...blank, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf' })).toBe(true)
  })
})
