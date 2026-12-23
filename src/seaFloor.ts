import type { LayerSpecification, SourceSpecification } from '@maplibre/maplibre-react-native'

// The id of the sea floor's source and of its layer in a style from groundStyle.
export const SEA_FLOOR = 'sea-floor'

// The width of its tiles in points (scripts/build-sea-floor.py).
const TILE_SIZE = 512

// The picture has no more detail past zoom 3, so it fades into the sea's plain color as the map goes closer, over the same
// zooms the terrain fades over (ground.ts).
export const SEA_FLOOR_FADE_FROM_ZOOM = 5.5
export const SEA_FLOOR_FADE_TO_ZOOM = 8

// The sea floor's file as MapLibre reads it: one archive of tiles (PMTiles), which MapLibre Native opens by itself and the
// web through pmtiles.web.ts.
export const seaFloorUrl = (file: string) => `pmtiles://${file}`

export function seaFloorSource(url: string): SourceSpecification {
  return { type: 'raster', url, tileSize: TILE_SIZE } as SourceSpecification
}

// The sea floor over the water: a picture in the ground's own blues, clear over the land and at the coasts. Hidden, and so
// never fetched, on a ground without one, so going from one ground to the other changes no layer's place.
export function seaFloorLayer(visible: boolean): LayerSpecification {
  return {
    id: SEA_FLOOR,
    type: 'raster',
    source: SEA_FLOOR,
    layout: { visibility: visible ? 'visible' : 'none' },
    paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], SEA_FLOOR_FADE_FROM_ZOOM, 1, SEA_FLOOR_FADE_TO_ZOOM, 0], 'raster-fade-duration': 0 }
  }
}
