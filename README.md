# @tastic/map

True-size maps on MapLibre for React Native and the web. A map the app moves itself (every gesture of the map's own is
off), GeoJSON sources and layers drawn from props or straight from the UI thread, OpenFreeMap's light and dark styles
with trims and an offline fallback, the scroll wheel on the web, and the geo math under it: Web Mercator and, on the
web, maplibre-gl's globe as MapLibre draws them, shapes turned across the sphere so they keep their true size and outline
wherever they're moved, camera fitting, pan and pinch about the fingers, and outlines put on the screen for hit tests.

Part of the `@tastic` game packages; the map under AtlasTastic, taken from How Big?.

## Install

```bash
npm install @tastic/map @maplibre/maplibre-react-native maplibre-gl
```

On iOS and Android the map is MapLibre Native (`@maplibre/maplibre-react-native`, a native module with a config plugin
for `app.json`); on the web it's `maplibre-gl`. Both also need `react`, `react-native`, `react-native-reanimated` and
`react-native-worklets`. The `./geo` entry needs none of them.

maplibre-gl loads a web worker from a URL of its own, which Metro doesn't bundle. Copy it into your app's `public/`
folder on every install, and add `public/maplibre-gl-worker.mjs` to `.gitignore`:

```json
"scripts": {
  "postinstall": "copy-maplibre-worker"
}
```

## Two entries

| Entry             | What's in it                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| `@tastic/map`     | Everything: the map, the style hook and trims, the wheel, the sources' types, and the geo math.          |
| `@tastic/map/geo` | The geo math alone. Imports no React, React Native or MapLibre, so code that can't load them can use it. |

The root entry is read from source (`src/`) by Metro, on the device, in the browser and in Expo's server render of a
web page, so `MapSurface.web.tsx` and `useWheel.web.ts` are picked on the web. Its built files have only the native map.

## Usage

```tsx
import { featureColor, MapSurface, type MapSource, NO_FEATURES, unprojectFromScreen, useMapStyle, useWheel, withoutLabels, zoomAround } from '@tastic/map'

function Board({ shapes, width, height }: Props) {
  const fetched = useMapStyle(dark, colors.background) // null until the style is in or 4 seconds pass
  const mapStyle = useMemo(() => fetched && withoutLabels(fetched), [fetched])
  const camera = useSharedValue(startCamera) // the map jumps to it whenever it changes
  const held = useSharedValue(NO_FEATURES) // set from the UI thread by your gesture, every frame of a drag

  const sources = useMemo<MapSource[]>(
    () => [
      { id: 'shapes', data: shapes, tolerance: 0, layers: [{ id: 'shapes-fill', type: 'fill', paint: { 'fill-color': featureColor('#0072B2') } }] },
      { id: 'held', animatedData: held, tolerance: 0, layers: [{ id: 'held-line', type: 'line', paint: { 'line-color': '#D55E00', 'line-width': 2 } }] }
    ],
    [shapes, held]
  )

  const layer = useRef<View>(null)
  useWheel(layer, (x, y, pixels) => {
    camera.value = zoomAround(unprojectFromScreen({ ...camera.value, width, height }, x, y), x, y, camera.value.zoom - pixels / 300, width, height)
  })

  return (
    <>
      {mapStyle ? <MapSurface mapStyle={mapStyle} camera={camera} startCamera={startCamera} sources={sources} width={width} height={height} /> : null}
      <GestureDetector gesture={yourGestures}>
        <View ref={layer} style={StyleSheet.absoluteFill} collapsable={false} />
      </GestureDetector>
    </>
  )
}
```

Put your gestures on a clear view over the map, not on a view around it: MapLibre Native has a long-press recognizer of
its own that can't be turned off. Show the map's credit yourself ("© OpenStreetMap · OpenMapTiles · OpenFreeMap"):
`MapSurface` turns MapLibre's attribution button off.

## The map

### `MapSurface`

| Prop              | Type                     |                                                                                                                                                                                                                                                |
| ----------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mapStyle`        | `StyleSpecification`     | The style, such as `useMapStyle`'s, trimmed as you like. A new object is a new style: the map loads it and draws the sources on it again.                                                                                                      |
| `camera`          | `SharedValue<MapCamera>` | Where the map looks. It jumps there whenever the value changes, from the UI thread or from React.                                                                                                                                              |
| `startCamera`     | `MapCamera`              | Where the map looks when it's first made. Its `projection` is read once: a globe camera draws the globe on the web for the map's life (The globe, below).                                                                                      |
| `sources`         | `readonly MapSource[]`   | Drawn on top of the style (or under a layer's `beforeId`), in order. Keep the array and each source's data the same objects between renders unless they've changed: on the web a changed source's data is sent to maplibre-gl's worker again.  |
| `width`, `height` | `number`                 | The map's size in points. It fills its parent; on the web maplibre-gl is sized by these.                                                                                                                                                       |
| `onReady`         | `() => void`, optional   | 0.2.0+. Called once, the first time the map has drawn its tiles and the sources (maplibre-gl's first `idle` after they're added; MapLibre Native's `onDidFinishRenderingMapFully`), for fading a map in. It may never come (no tiles offline). |

### `MapSource` and `MapLayer`

A source is `{ id, layers, tolerance?, data }`, `{ id, layers, tolerance?, animatedData }` or `{ id, layers, styleSource }`:

- `data: GeoJSON.FeatureCollection` is drawn again whenever a new object is passed.
- `animatedData: SharedValue<GeoJSON.FeatureCollection>` is drawn again every frame it changes, without a render: on
  iOS and Android it goes straight from the UI thread to MapLibre Native.
- `styleSource` (0.4.0+) draws the layers from one of the style's own sources, its vector tiles, by the style's name
  for it, rather than from data of yours: a part of the style taken out of it and drawn back while you list it, so it
  comes and goes without the style being loaded again (`styleLayersOf`, below). Its layers have a `source-layer`. They
  go over the style and under your other layers, and are left out while the style hasn't got that source (the blank
  style offline).
- `tolerance` is how far MapLibre simplifies a shape as it cuts it into tiles (its default is 0.375). `0` keeps every
  point, which a fill with narrow straits needs, or it crosses itself and draws stray slivers.

A layer is a MapLibre style layer of type `fill`, `line`, `circle` or `symbol` without its `source`, plus an optional
`beforeId`: the style's own layer to draw under, such as its names (`lastLabelsStart`). `beforeId` is read when the
layer is first added. A symbol layer with text needs a style with glyphs (`canDrawNames`), which the blank fallback
hasn't got.

| Export                     |                                                                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `NO_FEATURES`              | An empty feature collection.                                                                                                                |
| `featureColor(fallback)`   | A color expression: each feature's own `color` property, else `fallback`.                                                                   |
| `TILE_GRID`                | MapLibre's tile grid, 8,192 to a tile: a GeoJSON source's points are snapped to it, `TILE_GRID × 2^zoom` across the world at a tile's zoom. |
| `isAnimatedSource(source)` | Whether a source has `animatedData`.                                                                                                        |
| `isStyleSource(source)`    | Whether a source has `styleSource` (0.4.0+).                                                                                                |

## The style

`useMapStyle(dark, fallbackColor)` fetches OpenFreeMap's Positron (light) or Dark (`MAP_STYLE_URLS`), once a session.
It returns `null` until the style is in or `STYLE_WAIT_MS` (4 seconds) passes, whichever comes first; after the wait a
blank style in `fallbackColor` (`fallbackStyle`), which the real one replaces when it comes. Offline, or when the fetch
fails, the blank style stays, one object per color, so the map isn't redrawn. On a switch between light and dark the
old style stays until the new one is in.

Trim the style in a `useMemo` of your own:

| Function                   | Takes out                                                   |
| -------------------------- | ----------------------------------------------------------- |
| `withoutLabels(style)`     | Every name (symbol) layer.                                  |
| `withoutBoundaries(style)` | Country, state and disputed borders. Coastlines stay.       |
| `withoutRoads(style)`      | Roads, railways, airports and buildings.                    |
| `withoutRivers(style)`     | River lines and wide rivers' water. Lakes and the sea stay. |

`lastLabelsStart(style)` is the first of the style's closing run of name layers, for a layer's `beforeId`, and
`canDrawNames(style)` says whether it has glyphs.

To show or hide borders or rivers without loading the style again (0.4.0+), give the map the style trimmed of them and
list `styleLayersOf(style, part)` among its sources while you want them, `part` (`StylePart`) being `'boundaries'` or
`'rivers'`. It gives the layers `withoutBoundaries` or `withoutRivers` takes out, as style sources, one for each of the
style's sources they're drawn from (the wide rivers' water as a copy of each `water` fill layer, of the `river` class
alone, named `<layer>-river`). Each keeps its own id, so never list them with a style that still has them.

```tsx
const style = useMemo(() => full && withoutRivers(withoutBoundaries(full)), [full])
const borders = useMemo(() => (full ? styleLayersOf(full, 'boundaries') : []), [full])
const sources = useMemo(() => [...(showBorders ? borders : []), ...mine], [showBorders, borders, mine])
```

## The wheel

`useWheel(ref, handler)` hands `handler(x, y, pixels, turn)` every scroll of the wheel or a trackpad over the view
`ref` points at, on the web: where the pointer is in the view, how far it scrolled (positive down), and whether Shift
was down. The page doesn't scroll under it. On iOS and Android it does nothing (two fingers do its work).

## The globe

0.3.0+. A camera whose `projection` is `'globe'` draws maplibre-gl's globe on the web (its
`vertical-perspective` projection at every zoom), where a place keeps its size wherever it goes, rather than swelling
toward the poles as on Web Mercator. **On iOS and Android a globe needs MapLibre Native's globe build**, a pre-release
as of December 2026 (`2026.11.2-globe`, from maplibre/maplibre-native#4533), picked through
`@maplibre/maplibre-react-native`'s config plugin and a native build:

```json
["@maplibre/maplibre-react-native", { "android": { "nativeVersion": "2026.11.2-globe" }, "ios": { "nativeVersion": "2026.11.2-globe" } }]
```

With it, a globe camera sets the style's `projection` to `vertical-perspective`, as on the web, and the camera moves on
the UI thread (the native `Camera`'s `stop`, from Reanimated's animated props). That needs the native `Camera` to hand
Reanimated its view (`getAnimatableRef`), which maplibre-react-native 11.5.2 doesn't yet. On a released MapLibre Native,
a globe camera is drawn flat while the math puts things on a sphere, so give the phones flat cameras there:

```tsx
const projection: MapProjection = Platform.OS === 'web' ? 'globe' : 'mercator'
const startCamera = fitCamera(bounds, width, height, 0.9, padding, projection)
```

- **The camera carries the projection.** `projectToScreen`, `unprojectFromScreen`, `panCamera`, `pinchBase`,
  `pinchCamera`, `lerpCamera`, `boundsInView` and `projectPolygons` follow it; `fitCamera`, `worldCamera` and
  `minZoomFor` take it as their last argument, and `zoomAround` takes the camera it zooms from.
- **A globe camera's `zoom` is the globe's size**, MapLibre's zoom over the equator: MapLibre's own grows toward the
  poles, so the map is handed `mapLibreZoom(camera)` and a pan keeps the globe the same size.
- **`offset`** is where on the screen a globe camera's middle sits, in points from the screen's middle (MapLibre's
  padding, which `mapLibrePadding(camera)` gives). The globe is always drawn round it, so `fitCamera` with padding sets
  one, putting the globe in the part of the map inside the padding (above a panel, say). A flat camera has none.
- **Sizes on the screen:** `pointsPerDegree(camera, lat)` is how many points a degree of the globe takes at a latitude,
  1 / cos(latitude) more toward the poles on the flat map and the same everywhere on the globe.
- **Round the back:** `projectToScreen` puts a place on the far side on the rim, in its direction from the middle, so an
  outline over the horizon follows the rim; `onNearSide` says which side a place is on. `unprojectFromScreen` gives a
  point off the globe the nearest point of its rim.
- The globe's math matches maplibre-gl's own `map.project` to well under a point (checked in AtlasTastic, 2026-12-18).

## The geo math

Everything here is also on `@tastic/map/geo`. The functions marked `'worklet'` in the source run on the UI thread too.

| Area          | Exports                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Types         | `LonLat` (`[lon, lat]`), `GeoPolygon` (a GeoJSON Polygon or MultiPolygon), `MapCamera` (`{ center, zoom, projection?, offset? }`), `MapProjection` (`'mercator'` or `'globe'`), `ScreenOffset` (`{ x, y }`), `MapFrame` (a camera and the map's size), `MapPadding`, `MercatorBounds`, `Vec3`, `PreparedShape`                                                                                                                                                                                    |
| Web Mercator  | `TILE_SIZE` (512), `MAX_MERCATOR_LAT`, `MIN_ZOOM`, `MAX_ZOOM`, `mercatorX`, `mercatorY`, `lonFromMercatorX`, `latFromMercatorY`                                                                                                                                                                                                                                                                                                                                                                   |
| The globe     | `mapLibreZoom` (the zoom to hand MapLibre for a camera), `mapLibrePadding` (the padding that puts its middle at its `offset`), `onNearSide`, `globeRadius`, `globeRimRadius` and `zoomForRim` (the globe's size on the screen), `globeCameraDistance`, `GLOBE_FOV`                                                                                                                                                                                                                                                                                                      |
| Either        | `projectToScreen`, `unprojectFromScreen`, `pointsPerDegree` (points a degree of the globe takes at a latitude), `boundsInView` (a box all inside the map, or the part inside some padding)                                                                                                                                                                                                                                                                                                        |
| The camera    | `mercatorBounds`, `boundsCenter`, `fitCamera` (shapes filling a share of the map, with padding, flat or on the globe), `worldCamera`, `minZoomFor` and `clampCenterY` (where MapLibre itself stops; on the globe a third of the map's height across), `lerpCamera`, `flightMs`, `FLIGHT_MIN_MS`, `FLIGHT_MAX_MS`, `NO_PADDING`                                                                                                                                                                    |
| Gestures      | `panCamera` (a drag; on the globe it turns, as MapLibre's globe pans), `pinchBase` and `pinchCamera` (a pinch about the fingers, re-based when the finger count changes), `zoomAround` (a zoom about a point, given the camera it zooms from)                                                                                                                                                                                                                                                     |
| True size     | `prepareShape` (a shape ready to move: its middle, its outline as vectors, its label point), `placeShape` (moved to a spot, turned, and optionally scaled, by turning it across the sphere), `placeLabel`, `placementMatrix`, `scaleAbout`, `clampLatToMap` and `fitsOnMap` (stop a shape a degree inside Mercator's edge, `OVERLAY_LAT_LIMIT`), `sphereCenter`, `labelPoint` (the pole of inaccessibility of the largest part), `toVector`, `toLonLat`, `unwrapGeometry`, `unwrapLon`, `wrapLon` |
| On the screen | `projectPolygons` (outlines as screen points, in the copy of the world nearest the camera), `inPolygons`, `inRing`, `distanceToEdges`                                                                                                                                                                                                                                                                                                                                                             |

## Development

```bash
npm run verify   # lint, tests, typecheck, build
```

Try a change in an app through yalc:

```bash
yalc publish
cd ../AtlasTastic && yalc add @tastic/map && npm install
```

After each change, `npm run build && yalc push` here (`yalc push` doesn't build). Keep the app's `file:.yalc/...` in
`package.json` and its lockfile out of commits until the package is released.

## License

MIT
