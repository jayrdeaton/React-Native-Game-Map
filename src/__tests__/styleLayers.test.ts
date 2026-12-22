import type { StyleSpecification } from '@maplibre/maplibre-react-native'

import type { MapLayer, MapSource } from '../mapSources'
import { placeStyleLayers } from '../styleLayers'

const style = {
  version: 8,
  sources: { tiles: { type: 'vector', url: 'x' }, relief: { type: 'raster', tiles: ['x'] } },
  layers: [
    { id: 'background', type: 'background' },
    { id: 'water', type: 'fill', source: 'tiles', 'source-layer': 'water' },
    { id: 'names', type: 'symbol', source: 'tiles', 'source-layer': 'place' }
  ]
} as unknown as StyleSpecification

const line = (id: string, beforeId?: string): MapLayer => ({ id, type: 'line', 'source-layer': id, ...(beforeId ? { beforeId } : {}) })
const places = (sources: MapSource[]) => placeStyleLayers(sources, style).map(({ id, source, afterId, beforeId }) => ({ id, source, afterId, beforeId }))

describe('placeStyleLayers', () => {
  it("stacks them in the order listed, from the style's last layer up", () => {
    expect(places([{ id: 'a', styleSource: 'tiles', layers: [line('rivers'), line('borders')] }])).toEqual([
      { id: 'rivers', source: 'tiles', afterId: 'names' },
      { id: 'borders', source: 'tiles', afterId: 'rivers' }
    ])
  })

  it('puts one with a beforeId under that layer, and carries on from the one before it', () => {
    expect(
      places([
        { id: 'a', styleSource: 'tiles', layers: [line('rivers')] },
        { id: 'terrain', styleSource: 'relief', layers: [{ id: 'terrain', type: 'raster', beforeId: 'water' }] },
        { id: 'b', styleSource: 'tiles', layers: [line('borders')] }
      ])
    ).toEqual([
      { id: 'rivers', source: 'tiles', afterId: 'names' },
      { id: 'terrain', source: 'relief', beforeId: 'water' },
      { id: 'borders', source: 'tiles', afterId: 'rivers' }
    ])
  })

  it("leaves out the app's own data, and a source the style hasn't got", () => {
    expect(
      places([
        { id: 'data', data: { type: 'FeatureCollection', features: [] }, layers: [line('drawn')] },
        { id: 'gone', styleSource: 'missing', layers: [line('gone')] }
      ])
    ).toEqual([])
  })
})
