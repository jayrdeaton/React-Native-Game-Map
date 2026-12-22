import type { StyleSpecification } from '@maplibre/maplibre-react-native'

import { isStyleSource, type MapLayer, type MapSource } from './mapSources'

export type PlacedStyleLayer = MapLayer & { source: string; afterId?: string }

// Where the style sources' layers go on MapLibre Native, whose layers are each told the one they go over or under: each
// just above the one before it, from the style's own last layer up, so in the order listed, over the style and under the
// app's GeoJSON layers, whenever one comes. One with a `beforeId` goes under that layer of the style's instead, as on the
// web, and the rest carry on from the one before it. Those whose source the style hasn't got are left out.
export function placeStyleLayers(sources: readonly MapSource[], style: StyleSpecification): PlacedStyleLayer[] {
  let after = style.layers[style.layers.length - 1]?.id
  const placed: PlacedStyleLayer[] = []
  for (const source of sources) {
    if (!isStyleSource(source) || !style.sources[source.styleSource]) continue
    for (const layer of source.layers) {
      if (layer.beforeId) {
        placed.push({ ...layer, source: source.styleSource })
        continue
      }
      placed.push({ ...layer, source: source.styleSource, afterId: after })
      after = layer.id
    }
  }
  return placed
}
