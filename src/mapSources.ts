import type { CircleLayerSpecification, FillLayerSpecification, LineLayerSpecification, StyleSpecification, SymbolLayerSpecification } from '@maplibre/maplibre-react-native'
import type { SharedValue } from 'react-native-reanimated'

import type { MapCamera } from './geo/mercator'

// What MapSurface draws over the map: GeoJSON sources, each with the layers drawn from it, in order. A layer is a
// MapLibre style layer (fill, line, circle or symbol) without its `source`, which is the one it's listed under. Only a
// layer drawn from the style's own tiles (a `styleSource`) has a `source-layer`.
type WithoutSource<T> = T extends unknown ? Omit<T, 'source'> : never

export type MapLayer = WithoutSource<FillLayerSpecification | LineLayerSpecification | CircleLayerSpecification | SymbolLayerSpecification> & {
  // The style's own layer to draw under, such as its names (lastLabelsStart). On top of the style by default. Read
  // when the layer is first added: a layer already on the map stays where it is until the style is changed.
  beforeId?: string
}

type SourceBase = {
  id: string
  // How far MapLibre simplifies a shape as it cuts it into tiles, in tile pixels (its default 0.375 of a point). 0
  // keeps every point, which a narrow strait needs or a fill crosses itself and draws a sliver (AtlasTastic's
  // CLAUDE.md, "Fills without artifacts").
  tolerance?: number
  layers: readonly MapLayer[]
}

export type MapSource = SourceBase &
  (
    | {
        // Data that changes with the app's state: drawn again whenever a new object is passed.
        data: GeoJSON.FeatureCollection
        animatedData?: never
        styleSource?: never
      }
    | {
        // Data set from the UI thread, such as a shape following a finger, drawn again every frame it changes without
        // a render: on iOS and Android it goes straight from the UI thread to MapLibre Native.
        animatedData: SharedValue<GeoJSON.FeatureCollection>
        data?: never
        styleSource?: never
      }
    | {
        // Layers drawn from one of the style's own sources (its vector tiles, by the style's name for it), not from data
        // of the app's: a part taken out of the style and drawn back as the app lists it (styleLayersOf), so it comes
        // and goes without the style being loaded again. Drawn over the style and under the app's other layers, and only
        // while the style has that source (a blank style offline has none).
        styleSource: string
        data?: never
        animatedData?: never
      }
  )

export type MapSurfaceProps = {
  // The map's style, such as useMapStyle's, trimmed as the app likes. A new object is a new style: the map loads it
  // and draws the sources on it again.
  mapStyle: StyleSpecification
  // Where the map looks. The map's own gestures are all off: it jumps to this camera whenever it changes, so the app
  // moves it, from the UI thread or from React. A globe camera (`projection: 'globe'`) draws a globe on the web, its
  // projection read once, from `startCamera`. MapLibre Native has no globe yet (2026-12-18), so on the phones it would
  // draw the flat map with the globe's math: hand them flat cameras.
  camera: SharedValue<MapCamera>
  // Where the map looks when it's first made.
  startCamera: MapCamera
  // Drawn on top of the style (or under a layer's beforeId), in order. Keep the array and each source's data the same
  // objects between renders unless they've changed (useMemo): on the web a changed source's data is sent to
  // maplibre-gl's worker again.
  sources: readonly MapSource[]
  // The map's size in points. The map fills its parent; on the web maplibre-gl is sized by these.
  width: number
  height: number
  // Called once, the first time the map has drawn its tiles and the sources (unreleased): maplibre-gl's first `idle`
  // after the sources are added on the web, MapLibre Native's `onDidFinishRenderingMapFully` on the phones. For
  // fading a map in once there's something to show (AtlasTastic; Jay, 2026-12-18: the map "popping in late"). It may
  // never come (no tiles offline), so don't wait on it for anything but looks.
  onReady?: () => void
}

export const NO_FEATURES: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

// MapLibre's tile grid (EXTENT, on iOS, Android and the web): a GeoJSON source's points are snapped to it, 8,192 to a
// tile of 512 points, so 8,192 × 2^zoom across the world at a tile's zoom. A shape snapped to it beforehand at the
// zoom it's drawn from is drawn as it is.
export const TILE_GRID = 8192

// A color from each feature's own `color` property where it has one, else `fallback`: one layer can draw each
// player's shapes in their own color.
export type FeatureColor = ['coalesce', ['get', string], string]
export const featureColor = (fallback: string): FeatureColor => ['coalesce', ['get', 'color'], fallback]

export function isAnimatedSource(source: MapSource): source is SourceBase & { animatedData: SharedValue<GeoJSON.FeatureCollection> } {
  return source.animatedData !== undefined
}

export function isStyleSource(source: MapSource): source is SourceBase & { styleSource: string } {
  return source.styleSource !== undefined
}
