import type { StyleSpecification } from '@maplibre/maplibre-react-native'

import { canDrawNames, fallbackStyle, lastLabelsStart, styleLayersOf, withoutBoundaries, withoutLabels, withoutRivers, withoutRoads } from '../useMapStyle'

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

describe('styleLayersOf', () => {
  const positron = style([
    ['background', 'background'],
    ['water', 'fill', 'water'],
    ['waterway_river', 'line', 'waterway'],
    ['waterway_name', 'symbol', 'waterway'],
    ['boundary_2', 'line', 'boundary'],
    ['boundary_3', 'line', 'boundary'],
    ['highway_major', 'line', 'transportation']
  ])

  it("gives the borders as one style source's layers, in the style's order, without their source", () => {
    const [source, ...rest] = styleLayersOf(positron, 'boundaries')
    expect(rest).toEqual([])
    expect(source.id).toBe('boundaries:tiles')
    expect(source.styleSource).toBe('tiles')
    expect(source.layers.map((layer) => layer.id)).toEqual(['boundary_2', 'boundary_3'])
    expect(source.layers[0]).not.toHaveProperty('source')
    expect(source.layers[0]['source-layer']).toBe('boundary')
  })

  it('gives the rivers: the wide rivers as a copy of the water of the river class alone, then the river lines and names', () => {
    const [source] = styleLayersOf(positron, 'rivers')
    expect(source.layers.map((layer) => layer.id)).toEqual(['water-river', 'waterway_river', 'waterway_name'])
    expect(source.layers[0].filter).toEqual(['==', ['get', 'class'], 'river'])
  })

  it('are exactly what withoutBoundaries and withoutRivers take out', () => {
    const outOf = (trimmed: StyleSpecification) => positron.layers.filter((layer) => !trimmed.layers.some((kept) => kept.id === layer.id)).map((layer) => layer.id)
    expect(styleLayersOf(positron, 'boundaries')[0].layers.map((layer) => layer.id)).toEqual(outOf(withoutBoundaries(positron)))
    expect(
      styleLayersOf(positron, 'rivers')[0]
        .layers.map((layer) => layer.id)
        .filter((id) => id !== 'water-river')
    ).toEqual(outOf(withoutRivers(positron)))
  })

  it('keeps a water filter of its own with the river class', () => {
    const filtered = { ...positron, layers: positron.layers.map((layer) => (layer.id === 'water' ? { ...layer, filter: ['!=', ['get', 'brunnel'], 'tunnel'] } : layer)) } as StyleSpecification
    expect(styleLayersOf(filtered, 'rivers')[0].layers[0].filter).toEqual(['all', ['!=', ['get', 'brunnel'], 'tunnel'], ['==', ['get', 'class'], 'river']])
  })

  it('gives nothing for a style without them', () => {
    expect(styleLayersOf(fallbackStyle('#fff'), 'boundaries')).toEqual([])
    expect(styleLayersOf(fallbackStyle('#fff'), 'rivers')).toEqual([])
  })
})
