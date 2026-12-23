import type { LayerSpecification, SourceSpecification } from '@maplibre/maplibre-react-native'

import BOXES from './data/open-sea.json'

// The id of the open sea's source and of its layer in a style from groundStyle.
export const OPEN_SEA = 'open-sea'

// The boxes are in half degrees.
const PER_DEGREE = 2

let source: SourceSpecification | null = null

// The sea well clear of any coast (open-sea.json, scripts/build-open-sea.mjs), drawn between the terrain and the style's
// own water in the same color, so it's never seen. As a map goes from one level of its tiles to the next, the water has
// been missing from part of the globe for a frame, and what showed was the terrain's picture, whose sea is white
// (AtlasTastic on Jay's iPhone, 2026-12-22: "a bit of a flicker in the globe when choosing a game"). This is one tile at
// every zoom (`maxzoom` 0), so it has no level to change. Made once: the boxes never change, and MapLibre reads the
// same source again for each new style.
export function openSeaSource(): SourceSpecification {
  source ??= {
    type: 'geojson',
    data: {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'MultiPolygon',
        coordinates: BOXES.map((box) => {
          const [west, south, east, north] = box.map((each) => each / PER_DEGREE)
          return [[[west, south], [east, south], [east, north], [west, north], [west, south]]] // prettier-ignore
        })
      }
    },
    maxzoom: 0,
    // A box simplified away would leave a hole.
    tolerance: 0
  }
  return source
}

// Smooth edges would show as lines between the boxes, which meet and never overlap.
export function openSeaLayer(water: string): LayerSpecification {
  return { id: OPEN_SEA, type: 'fill', source: OPEN_SEA, paint: { 'fill-color': water, 'fill-antialias': false } }
}
