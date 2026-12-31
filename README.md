# @rific/map

True-size maps on MapLibre for React Native and the web. A map the app moves itself (every gesture of the map's own is
off), GeoJSON sources and layers drawn from props or straight from the UI thread, OpenFreeMap's light and dark styles
with trims and an offline fallback, the scroll wheel on the web, and the geo math under it: Web Mercator and, on the
web, maplibre-gl's globe as MapLibre draws them, shapes turned across the sphere so they keep their true size and outline
wherever they're moved, camera fitting, pan and pinch about the fingers, and outlines put on the screen for hit tests.

Part of the `@rific` packages, and `@tastic/map` until 0.9.5: the map under AtlasTastic, How Big? and Shifting Borders.

**[Overview](https://rific.jaydeaton.com/packages/map)**: an info page in the Rific Starter showcase, since this is an optional package with no runnable demo there.

## Install

```bash
npm install @rific/map @maplibre/maplibre-react-native maplibre-gl expo-asset expo-file-system
```

On iOS and Android the map is MapLibre Native (`@maplibre/maplibre-react-native`, a native module with a config plugin
for `app.json`); on the web it's `maplibre-gl`. Both also need `react`, `react-native`, `react-native-reanimated` and
`react-native-worklets`. A globe's halo and stars (`MapSurface`'s `space`) need `react-native-svg`. The `./geo` entry
needs none of them.

`expo-asset` (0.8.0+) finds the sea floor's file (`useSeaFloor`, The ground). The file comes with this package and goes into
your app by itself: it ends in `.db`, which Expo's Metro and Jest presets take as an asset. On Android `expo-file-system`
(0.8.0+) keeps a copy of it in the app's own files (`rific-map/`), since `expo-asset`'s is in the cache, which the
system may empty while the app runs.

maplibre-gl loads a web worker from a URL of its own, which Metro doesn't bundle. Copy it into your app's `public/`
folder on every install, and add `public/maplibre-gl-worker.mjs` to `.gitignore`:

```json
"scripts": {
  "postinstall": "copy-maplibre-worker"
}
```

## Two entries

| Entry            | What's in it                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `@rific/map`     | Everything: the map, the ground, the halo and stars, the glide, the style hook and trims, the wheel, the sources' types, and the geo math. |
| `@rific/map/geo` | The geo math alone. Imports no React, React Native or MapLibre, so code that can't load them can use it.                                   |

The root entry is read from source (`src/`) by Metro, on the device, in the browser and in Expo's server render of a
web page, so `MapSurface.web.tsx` and `useWheel.web.ts` are picked on the web. Its built files have only the native map.

## Usage

```tsx
import { featureColor, MapSurface, type MapSource, NO_FEATURES, unprojectFromScreen, useMapStyle, useWheel, withoutLabels, zoomAround } from '@rific/map'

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

| Prop              | Type                                      |                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mapStyle`        | `StyleSpecification`                      | The style, such as `useMapStyle`'s, trimmed as you like. A new object is a new style: the map loads it and draws the sources on it again.                                                                                                                                                                                                                                                                                                                                   |
| `camera`          | `SharedValue<MapCamera>`                  | Where the map looks. It jumps there whenever the value changes, from the UI thread or from React.                                                                                                                                                                                                                                                                                                                                                                           |
| `startCamera`     | `MapCamera`                               | Where the map looks when it's first made. Its `projection` is read once: a globe camera draws the globe for the map's life, on the phones with MapLibre Native's globe build (The globe, below).                                                                                                                                                                                                                                                                            |
| `sources`         | `readonly MapSource[]`                    | Drawn on top of the style (or under a layer's `beforeId`), in order. Keep the array and each source's data the same objects between renders unless they've changed: on the web a changed source's data is sent to maplibre-gl's worker again.                                                                                                                                                                                                                               |
| `width`, `height` | `number`                                  | The map's size in points. It fills its parent; on the web maplibre-gl is sized by these.                                                                                                                                                                                                                                                                                                                                                                                    |
| `onReady`         | `() => void`, optional                    | 0.2.0+. Called the first time the map has drawn its tiles and the sources, and again for each new `mapStyle` (0.6.0+; once in all before) (maplibre-gl's first `idle` after they're added; MapLibre Native's `onDidFinishRenderingMapFully`), for fading a map in, or a layer that needs another drawn over it. It may never come (no tiles offline).                                                                                                                       |
| `flight`          | `MapFlight \| null`, optional             | 0.6.0+. A flight of the map's own, `{ id, to }`: MapLibre's `flyTo`, for a long move (Flights, below).                                                                                                                                                                                                                                                                                                                                                                      |
| `flying`          | `SharedValue<boolean>`, optional          | 0.6.0+. True while the map flies. The map doesn't jump to `camera` meanwhile; setting it false ends the flight where the camera is.                                                                                                                                                                                                                                                                                                                                         |
| `onLanded`        | `(id: number) => void`, optional          | 0.6.0+. Called with a flight's id when it lands.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `captureRef`      | `RefObject<MapCapture \| null>`, optional | 0.6.0+. Where the map puts a `MapCapture` once it can make one: `() => Promise<string>`, an image of the map as it is now, its sources and all, without what's drawn over it (a file URI on iOS and Android, from MapLibre Native's `createStaticMapImage`; a PNG data URI on the web, from the canvas).                                                                                                                                                                    |
| `space`           | `MapSpace`, optional                      | 0.6.0+. The space round a globe: `{ color, halo?, haloShown?, haloStrength?, stars? }`. `color` is the screen's behind the map (seen through it on iOS and the web; on Android the map paints it and the stars, through this package's patch to maplibre-react-native: The globe, below); `halo` a soft halo's color (The halo, below), faded by `haloShown` (0 to 1) and scaled by `haloStrength`; `stars` a field of stars (Stars, below). |

### `MapSource` and `MapLayer`

A source is `{ id, layers, tolerance?, data }`, `{ id, layers, tolerance?, animatedData }` or `{ id, layers, styleSource }`:

- `data: GeoJSON.FeatureCollection` is drawn again whenever a new object is passed. Data that changes all at once
  (another place lit, say) is better given a new source `id`: under the same id MapLibre goes on drawing tiles cut
  from the old data until the new ones are ready, so the old shape shows for a moment, or nothing does (AtlasTastic's
  `placedKey`).
- `animatedData: SharedValue<GeoJSON.FeatureCollection>` is drawn again every frame it changes, without a render: on
  iOS and Android it goes straight from the UI thread to MapLibre Native.
- `styleSource` (0.4.0+) draws the layers from one of the style's own sources, its vector tiles, by the style's name
  for it, rather than from data of yours: a part of the style taken out of it and drawn back while you list it, so it
  comes and goes without the style being loaded again (`styleLayersOf`, below). Its layers have a `source-layer`, or
  are `raster` layers (0.6.0+) on a picture the style lists, such as OpenFreeMap's shaded relief, `ne2_shaded`. They
  go over the style and under your other layers, or under a layer of the style's own that you name as their `beforeId`
  (0.7.0+ on iOS and Android), and are left out while the style hasn't got that source (the blank style offline).
- `tolerance` is how far MapLibre simplifies a shape as it cuts it into tiles (its default is 0.375). `0` keeps every
  point, which a fill with narrow straits needs, or it crosses itself and draws stray slivers.

A layer is a MapLibre style layer of type `fill`, `line`, `circle` or `symbol` without its `source`, plus an optional
`beforeId`: the style's own layer to draw under, such as its names (`lastLabelsStart`), or one of your own layers
(0.6.0+), which it stays under as sources come and go (the web stacks your layers without a `beforeId` first and those
with one after). `beforeId` is read when the layer is first added. A symbol layer with text needs a style with glyphs
(`canDrawNames`), which the blank fallback hasn't got.

| Export                                   |                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NO_FEATURES`                            | An empty feature collection.                                                                                                                                                                                                                                                                                                                                                                                          |
| `featureColor(fallback)`                 | A color expression: each feature's own `color` property, else `fallback`.                                                                                                                                                                                                                                                                                                                                             |
| `TILE_GRID`                              | MapLibre's tile grid, 8,192 to a tile: a GeoJSON source's points are snapped to it, `TILE_GRID × 2^zoom` across the world at a tile's zoom.                                                                                                                                                                                                                                                                           |
| `isAnimatedSource(source)`               | Whether a source has `animatedData`.                                                                                                                                                                                                                                                                                                                                                                                  |
| `isStyleSource(source)`                  | Whether a source has `styleSource` (0.4.0+).                                                                                                                                                                                                                                                                                                                                                                          |
| `readyMapData(data, characters = 50000)` | 0.6.0+. Gets a source's data ready for the native map a part at a time (about `characters` of its text a call, a feature at the least), and is true once it's all ready. Call it in idle time before a big source goes on the map, so the map doesn't hold the JavaScript thread up when it does (AtlasTastic's loadout readies a board this way). Always true on the web, where maplibre-gl takes the data as it is. |

### Flights

0.6.0+. The app moves the camera itself a frame at a time for short moves, but a long one (to a new place) is better
flown by MapLibre: moved a frame at a time across the world, MapLibre Native cancelled tile requests mid-move and never
asked again, leaving the map on coarse tiles (How Big?, 2026-12-02). Give the map a `flight`, `{ id, to }`, a new `id`
for each flight:

- The map flies there with MapLibre's `flyTo`, started once the JavaScript thread is idle on the phones (`whenIdle`,
  below), and sets `flying` true.
- It lands after `flightMs(from, to)` (600 to 1800 ms by how far it goes), is put exactly at `to`, sets `flying` false
  and calls `onLanded(id)`. The same `id` with a new `to` retargets it mid-air, keeping its landing time.
- Set `camera` to `to` as you start the flight, with `flying` true first, to put what you draw over the map at its
  landing unseen: the map doesn't jump to `camera` while it flies.
- A gesture takes the map from a flight by setting `flying` false: the map then jumps to `camera` as usual.
- On the web a jump queued before a flight began is dropped, so a jump still on its way can't cancel the flight.

`whenIdle(start)` runs `start` once the JavaScript thread is idle on the phones (at most `IDLE_WAIT_MS`, 1.2 s), and at
once on the web, and returns a cancel. A screen being built commits to React again and again, and Reanimated holds its
updates to the map's camera while React commits, so a flight started with the screen came through as one jump at its
end (AtlasTastic, 2026-12-20). `MapSurface` uses it for its flights; use it for any camera animation started as a
screen mounts.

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

0.6.0+, two more:

- `withClearBorders(style, colors?)` makes borders you can see: state and province lines at every zoom (Positron draws
  them only from zoom 8, closer in than a state is framed; OpenFreeMap's tiles carry admin level 4 from zoom 2), and
  Dark's borders lightened to Positron's contrast (states 34% gray, countries 38%). With `colors` (0.7.0+,
  `BorderColors`, `{ country, state }`) every border is drawn in them instead: a ground's own `borders` (The ground,
  below), which read on its terrain.
- `withLayerSlot(style, id)` adds a hidden layer `id` at the start of the style's closing run of names, or last in a
  style without names. Give it as your layers' `beforeId` so they go under the names in every style, the blank fallback
  and a style trimmed of its names included. **A layer's `beforeId` must never change once it's on the map:**
  MapLibre React Native 11.5 crashes on Android when it does (set to none, or to another id while a new style loads).
  Trim the style first, then add the slot.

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

## The ground

0.7.0+. The map's colors, so apps on it look the same: a deep blue sea with its floor (0.8.0+) and green land with its
shaded terrain, or OpenFreeMap's own greys, in black space with stars. Both are painted on Positron, whatever the app's own light or dark
mode, so the map always looks the same.

```tsx
const ground = GROUNDS[name] // 'vivid' or 'muted' (GroundName)
const full = useMapStyle(false, ground.land)
const seaFloor = useSeaFloor() // undefined for a moment the first time: wait for it, so the map isn't styled twice
const style = useMemo(() => (full && seaFloor !== undefined ? withClearBorders(groundStyle(full, ground, seaFloor), ground.borders) : null), [full, ground, seaFloor])
const [drawn, setDrawn] = useState<StyleSpecification | null>(null)
const terrain = useMemo(() => (style ? terrainSources(style, ground, drawn === style) : []), [style, ground, drawn])
const sources = useMemo(() => [...terrain, ...mine], [terrain, mine])
const space = useMemo(() => groundSpace(ground), [ground])
// <MapSurface mapStyle={style} sources={sources} space={space} onReady={() => setDrawn(style)} ... />
```

| Export                                                                                 |                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GROUNDS`                                                                              | The two grounds, `vivid` and `muted` (`GroundName`), each a `Ground`: `land` and `water`, `shallows` (the light blue of the coasts and lakes over a sea floor, vivid's alone, 0.8.0+), `cover` (ice, the South Pole's ice, woods, parks and the water's names, vivid's alone), `borders` (for `withClearBorders`, vivid's alone) and `glow` (`{ color, strength }`).                                                        |
| `groundStyle(style, ground, seaFloor?)`                                                | Positron painted in the ground's colors, with a hidden layer, `TERRAIN_SLOT`, under its water for the terrain to go under. Right over the water go the open sea in the deep sea's color, so the terrain's white sea doesn't flash there while the water changes tiles, and with `seaFloor` (0.8.0+, `useSeaFloor`'s) the sea floor, hidden in Muted. Ice covers the South Pole (0.9.0+), where a globe stretches the last row of the map's tiles. The blank style offline is handed back as it is. |
| `useSeaFloor()`                                                                        | 0.8.0+. The sea floor for `groundStyle`: the shelves along the coasts light, the deep basins and trenches dark, the ridges and seamounts shaded. A picture that comes with the package (about 1 MB, nothing fetched from another server), so it's a url, `undefined` while it's being found and `null` if it can't be read, when the sea is plain.                                                    |
| `SEA_FLOOR`, `SEA_FLOOR_FADE_FROM_ZOOM`, `SEA_FLOOR_FADE_TO_ZOOM`, `seaFloorUrl(file)` | 0.8.0+. Its layer's id; the zooms it fades into plain deep blue over, 5.5 to 8, as the terrain does; and the url MapLibre reads such a file by, for a map drawn outside React (a script).                                                                                                                                                                                                             |
| `terrainSources(style, ground, ready)`                                                 | Natural Earth's shaded relief (public domain, served by OpenFreeMap) for `sources`, under the style's water. Unseen until `ready`, so the globe never has a white sea while its water is fetched. Hidden in Muted. None on a style without the picture.                                                                                                                                               |
| `TERRAIN_FADE_FROM_ZOOM`, `TERRAIN_FADE_TO_ZOOM`, `TERRAIN_FADE_MS`                    | The relief has no detail past zoom 5, so it fades into the land from 5.5 to 8; and how long it takes to come in once `ready`.                                                                                                                                                                                                                                                                         |
| `groundSpace(ground, haloShown?)`                                                      | `MapSurface`'s `space`: `SPACE` (black) with stars and the ground's glow, a thin blue one in Vivid and a soft grey one in Muted.                                                                                                                                                                                                                                                                      |
| `MAP_INK`                                                                              | `{ text, variant, halo }`, neutral colors for lines and words drawn on the map, the same in both modes as the map is.                                                                                                                                                                                                                                                                                 |

Your own layers that go over the terrain and under the sea take the style's `water` layer as their `beforeId`. The
terrain is light everywhere and Vivid's sea is dark but for its coasts, so a shape in a color of its own needs a light edge round it to
stand out from the sea.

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
Reanimated its view (`getAnimatableRef`), which maplibre-react-native 11.5.2 doesn't yet, so this package ships a patch
for it (`patches/`, 0.9.0+). Install [patch-package](https://github.com/ds300/patch-package) and apply it on every
install, from the app's `package.json`:

```json
"postinstall": "patch-package --patch-dir node_modules/@rific/map/patches && copy-maplibre-worker"
```

It's native code, so an app needs a new build after a change to it. The patch also keeps a globe its size near the poles
on iOS, where the camera took any zoom under 0 for 0 and the globe swelled past about 70 degrees, and asks Android for a
frame on every new surface, so the map isn't black after another screen covered it. The same patch gives `Map` a `spaceColor` and a
`spaceStars` prop, which `MapSurface` sets from `space` on Android: the map's GL surface gets an alpha config, is made
translucent and drawn as a media overlay, and an `MLRNSpaceView` surface under it shows the space's color and its stars.
Without it the space round a globe is black on Android, whatever is behind the map, with no stars. In an app built with an
older copy of the patch (before `spaceStars`), this version's JavaScript draws no stars on Android, so don't send it to one over the air. It also has the map view keep its sources in a `LinkedHashMap`: Android puts them back
after every new style in the order that map gives, and a plain `HashMap` has none, so going from one ground to the other
could leave the names under the shapes. On a released MapLibre Native,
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
- **The projection is fixed** when a map is made. To switch between the globe and the flat map, mount a new
  `MapSurface` (`key={projection}`) with a `startCamera` in the new projection.

### The halo

0.6.0+. For `space.halo`, `MapSurface` draws a soft halo round a globe, under the map (over it on Android, with the
globe cut out, starting just inside its edge, faded out while the globe changes size and back once it's still). Through a `flight` it fades out where
the globe was and back in where it lands (0.7.0+), as `camera` already holds the landing by then. It shows only in the space round the globe, and its inner edge outlines the globe where land meets that
space. Without it the globe reads as a flat disk, and in light mode the Arctic's near-white land runs into the
background. The map's text color is a good one (a soft shade in light mode, a faint glow in dark). It needs
`react-native-svg` (an optional peer). `haloBox(camera, width, height)` is where it goes (null once the globe covers
the screen), `HALO_REACH` how far past the rim (a share of the globe's radius) and `HALO_STOPS` its gradient.
`space.haloStrength` scales its opacity: 1 is the soft shade, 0.2 at the rim; a color of its own at 3.6 is a thin
glow (AtlasTastic's blue atmosphere on black space).

### Stars

0.6.0+. For `space.stars`, `MapSurface` draws a field of stars in the space round a globe, the same every time
(`starLayers(width, height, hole?)` on `@rific/map/geo`, leaving out those that touch `hole`, 0.7.0+: about 11 to every 128 points square from a seeded random, four
brightnesses, about a fifth of them blue, `STAR_COLORS`, each brightness one path). It sits still while the globe turns,
grows and moves in front of it. It's drawn once, under the map: in a view on iOS and the web, where the map is clear outside
the globe, and on Android, where nothing in the window shows through the map, by the native map itself (`spaceStars`, The
globe, above). `haloShown` brings the stars in as it leaves 0, faded with it on iOS and the web and over 0.3 seconds on
Android.

### Space in an image

0.7.0+. The stars and the halo are drawn beside the map, not in it, so an image from `captureRef` has neither.
`<SpaceStill camera={camera} width={width} height={height} space={space} />` draws both still, clear over the globe:
lay it over the image at the map's own size, with `space.color` behind the two, `camera` being where the map looked as
the image was made. It draws nothing for a flat map or once the globe covers the screen.

## The glide

0.6.0+. `useMapGlide(camera)` gives `{ glide, stop }`, worklets, for a pan that glides to a stop once the finger lifts,
on the globe and the flat map alike. Call `glide(start, dx, dy, vx, vy, height)` from a pan's `onEnd`: the camera the
pan started from, how far it went, the finger's speed in points a second and the map's height. It carries on through
`panCamera` with Reanimated's `withDecay` (`GLIDE_DECELERATION`, 0.998), from at least `GLIDE_MIN_SPEED` (120 points a
second) and at most `GLIDE_MAX_SPEED` (6,000). Call `stop()` on any touch, pinch or flight.

```tsx
const glide = useMapGlide(camera)
const pan = Gesture.Pan()
  .onBegin(() => glide.stop())
  .onUpdate((e) => camera.set(panCamera(start.value, e.translationX, e.translationY, height)))
  .onEnd((e) => glide.glide(start.value, e.translationX, e.translationY, e.velocityX, e.velocityY, height))
```

## The geo math

Everything here is also on `@rific/map/geo`. The functions marked `'worklet'` in the source run on the UI thread too.

| Area          | Exports                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Types         | `LonLat` (`[lon, lat]`), `GeoPolygon` (a GeoJSON Polygon or MultiPolygon), `MapCamera` (`{ center, zoom, projection?, offset? }`), `MapProjection` (`'mercator'` or `'globe'`), `ScreenOffset` (`{ x, y }`), `MapFrame` (a camera and the map's size), `MapPadding`, `MercatorBounds`, `Vec3`, `PreparedShape`                                                                                                                                                                                    |
| Web Mercator  | `TILE_SIZE` (512), `MAX_MERCATOR_LAT`, `MIN_ZOOM`, `MAX_ZOOM`, `mercatorX`, `mercatorY`, `lonFromMercatorX`, `latFromMercatorY`                                                                                                                                                                                                                                                                                                                                                                   |
| The globe     | `mapLibreZoom` (the zoom to hand MapLibre for a camera), `mapLibrePadding` (the padding that puts its middle at its `offset`), `onNearSide`, `globeRadius`, `globeRimRadius` and `zoomForRim` (the globe's size on the screen), `globeCameraDistance`, `GLOBE_FOV`, `haloBox`, `HALO_REACH`, `HALO_STOPS`, `starLayers`, `STAR_COLORS`                                                                                                                                                            |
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
cd ../AtlasTastic && yalc add @rific/map && npm install
```

After each change, `npm run build && yalc push` here (`yalc push` doesn't build). Keep the app's `file:.yalc/...` in
`package.json` and its lockfile out of commits until the package is released.

## License

MIT
