import type { StyleSpecification } from '@maplibre/maplibre-react-native'

import { canDrawNames, fallbackStyle, lastLabelsStart, styleLayersOf, withClearBorders, withLayerSlot, withoutBoundaries, withoutLabels, withoutRivers, withoutRoads } from '../useMapStyle'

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

describe('withLayerSlot', () => {
  const SLOT = 'app-slot'
  const dark = style([
    ['background', 'background'],
    ['water', 'fill'],
    ['water_name', 'symbol'],
    ['roads', 'line'],
    ['place_city', 'symbol'],
    ['place_country', 'symbol']
  ])
  const ids = (layers: StyleSpecification['layers']) => layers.map((layer) => layer.id)

  // How Big?'s places go under it: their beforeId never changes, whatever the style.
  it('goes just under the closing run of names', () => {
    expect(ids(withLayerSlot(dark, SLOT).layers)).toEqual(['background', 'water', 'water_name', 'roads', SLOT, 'place_city', 'place_country'])
  })

  it('goes last with the names taken out, in a style without names, and on the blank style', () => {
    expect(ids(withoutLabels(withLayerSlot(dark, SLOT)).layers)).toEqual(['background', 'water', 'roads', SLOT])
    expect(ids(withLayerSlot(withoutLabels(dark), SLOT).layers)).toEqual(['background', 'water', 'roads', SLOT])
    expect(ids(withLayerSlot(fallbackStyle('#fff'), SLOT).layers)).toEqual(['background', SLOT])
  })

  it('is out of sight', () => {
    expect(withLayerSlot(dark, SLOT).layers.find((layer) => layer.id === SLOT)).toEqual({ id: SLOT, type: 'background', layout: { visibility: 'none' } })
  })
})

describe('withClearBorders', () => {
  // Positron's state and province lines start at zoom 8, closer than a state is usually framed.
  it('shows state lines at every zoom and leaves the other layers alone', () => {
    const positron = {
      version: 8,
      sources: {},
      layers: [
        { id: 'boundary_3', type: 'line', source: 'tiles', 'source-layer': 'boundary', minzoom: 8 },
        { id: 'roads', type: 'line', source: 'tiles', minzoom: 5 }
      ]
    } as unknown as StyleSpecification
    expect(withClearBorders(positron).layers).toEqual([
      { id: 'boundary_3', type: 'line', source: 'tiles', 'source-layer': 'boundary' },
      { id: 'roads', type: 'line', source: 'tiles', minzoom: 5 }
    ])
  })

  // Dark's borders are only a shade off its land; the rest of their paint stays as it is.
  it("lightens Dark's state and country lines and keeps the rest of their paint", () => {
    const dark = {
      version: 8,
      sources: {},
      layers: [
        { id: 'boundary_state', type: 'line', source: 'tiles', paint: { 'line-color': 'hsl(0,0%,21%)', 'line-dasharray': [2, 2] } },
        { id: 'boundary_country_z0-4', type: 'line', source: 'tiles', maxzoom: 5, paint: { 'line-color': 'hsl(0,0%,23%)' } },
        { id: 'boundary_country_z5-', type: 'line', source: 'tiles', minzoom: 5, paint: { 'line-color': 'hsl(0,0%,23%)' } },
        { id: 'water', type: 'fill', source: 'tiles', paint: { 'fill-color': 'rgb(27,27,29)' } }
      ]
    } as unknown as StyleSpecification
    expect(withClearBorders(dark).layers).toEqual([
      { id: 'boundary_state', type: 'line', source: 'tiles', paint: { 'line-color': 'hsl(0,0%,34%)', 'line-dasharray': [2, 2] } },
      { id: 'boundary_country_z0-4', type: 'line', source: 'tiles', maxzoom: 5, paint: { 'line-color': 'hsl(0,0%,38%)' } },
      { id: 'boundary_country_z5-', type: 'line', source: 'tiles', minzoom: 5, paint: { 'line-color': 'hsl(0,0%,38%)' } },
      { id: 'water', type: 'fill', source: 'tiles', paint: { 'fill-color': 'rgb(27,27,29)' } }
    ])
  })
})
