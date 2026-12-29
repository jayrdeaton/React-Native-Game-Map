import type { CircleLayerSpecification, FillLayerSpecification, LineLayerSpecification, RasterLayerSpecification, StyleSpecification, SymbolLayerSpecification } from '@maplibre/maplibre-react-native'
import type { RefObject } from 'react'
import type { SharedValue } from 'react-native-reanimated'

import type { MapCamera } from './geo/mercator'

// What MapSurface draws over the map: GeoJSON sources, each with the layers drawn from it, in order. A layer is a
// MapLibre style layer (fill, line, circle or symbol) without its `source`, which is the one it's listed under. Only a
// layer drawn from the style's own tiles (a `styleSource`) has a `source-layer`, or is a raster: a picture the style lists
// as a source, such as OpenFreeMap's shaded relief (`ne2_shaded`).
type WithoutSource<T> = T extends unknown ? Omit<T, 'source'> : never

export type MapLayer = WithoutSource<FillLayerSpecification | LineLayerSpecification | CircleLayerSpecification | SymbolLayerSpecification | RasterLayerSpecification> & {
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
        // and goes without the style being loaded again. Drawn over the style and under the app's other layers, or under a
        // layer of the style's own with a `beforeId`, and only while the style has that source (a blank style offline has
        // none).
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
  // moves it, from the UI thread or from React. A globe camera (`projection: 'globe'`) draws a globe, its projection
  // read once, from `startCamera`: on the web always, on iOS and Android with MapLibre Native's globe build (the
  // README's The globe). A map's projection can't change, so to switch, mount a new MapSurface (a `key` of the
  // projection).
  camera: SharedValue<MapCamera>
  // Where the map looks when it's first made.
  startCamera: MapCamera
  // Drawn on top of the style (or under a layer's beforeId), in order. Keep the array and each source's data the same
  // objects between renders unless they've changed (useMemo): a new data object is turned into text again on the phones
  // (once an object, so two sources or two screens with the same places should pass the same one) and sent to
  // maplibre-gl's worker again on the web.
  sources: readonly MapSource[]
  // The map's size in points. The map fills its parent; on the web maplibre-gl is sized by these.
  width: number
  height: number
  // Called the first time the map has drawn its tiles and the sources, and again for each new style (0.6.0+; once in all
  // before): maplibre-gl's first `idle` after the sources are added on the web, MapLibre Native's
  // `onDidFinishRenderingMapFully` on the phones. For fading a map in once there's something to show (AtlasTastic; Jay,
  // 2026-12-18: the map "popping in late"), or a layer in once the one that goes over it is drawn. It may never come (no
  // tiles offline), so don't wait on it for anything but looks.
  onReady?: () => void
  // A flight of the map's own (0.6.0+): MapLibre's flyTo, for a long move such as to a new place, where the app's own
  // camera moved a frame at a time left MapLibre Native on coarse tiles it had cancelled mid-move and never asked for
  // again (How Big?, 2026-12-02). Set while it's under way, null otherwise. A new `id` is a new flight; the same one
  // with a new `to` is retargeted mid-air, keeping its landing time. It lands after a time of its own (flightMs, longer
  // the farther it goes), when the map is put exactly at `to` and `onLanded` is called with its id.
  flight?: MapFlight | null
  // True while the map flies (0.6.0+), optional: the map doesn't jump to `camera` meanwhile, so the app can set the
  // camera to where the flight lands at once (to put what it draws there unseen) by setting this true first. The map
  // sets it true as a flight starts and false when it lands, and setting it false sooner (a gesture taking the map
  // from the flight) ends the flight where the camera is.
  flying?: SharedValue<boolean>
  onLanded?: (id: number) => void
  // Where the map puts a MapCapture once it can make one, for an image of the map (0.6.0+).
  captureRef?: RefObject<MapCapture | null>
  // What shows round a globe, where the map draws nothing (0.6.0+). A flat map has none.
  space?: MapSpace
}

// The space round a globe: `color`, the screen's own behind the map (seen through the map on iOS and the web; on
// Android nothing behind a map shows through it, so the map paints it), and `halo`, the color of a soft halo round the
// globe (the map's text color is a good one), with none left out. `haloShown` fades the halo, 0 to 1.
// `haloStrength` scales the halo's opacity (1, the default, is a soft shade: 0.2 at the rim), so a color of its own can
// be a glow (AtlasTastic's blue atmosphere on black space, 3.6). `stars` draws a field of stars in the space round the
// globe, the same every time, behind the globe and never moving; `haloShown` brings them in too.
export type MapSpace = { color: string; halo?: string; haloShown?: SharedValue<number>; haloStrength?: number; stars?: boolean }

// A flight of the map's own (MapSurfaceProps' `flight`): its id and where it lands.
export type MapFlight = { id: number; to: MapCamera }

// Makes an image of the map as it is now, its sources and all, without what the app draws over it: a file URI on iOS
// and Android (MapLibre Native's createStaticMapImage), a PNG data URI on the web (the canvas, read in the frame it's
// drawn, since WebGL clears it after).
export type MapCapture = () => Promise<string>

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
