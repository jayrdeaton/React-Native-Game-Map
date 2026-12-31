# CLAUDE.md

This file provides guidance to Claude Code when working in this repository.

# @rific/map

True-size maps on MapLibre for React Native and the web: the map the app moves itself (`MapSurface`), the style hook
and trims (`useMapStyle`), the web's wheel (`useWheel`), and the geo math under them (`src/geo`). The README is the API.
Users: AtlasTastic (`~/Developer/AtlasTastic`) since 2026-12-09, How Big? (`~/Developer/HowBig`) since 2026-12-20
(below), and Shifting Borders (`~/Developer/ShiftingBorders`). The plan behind it is `/Users/jay/Downloads/Plans/AtlasTastic-Plan.md`, "What it's built on".

**Read How Big?'s `.claude/CLAUDE.md`, "Real map", before changing the map.** It records every MapLibre lesson this code
carries: the gestures on a clear view over the map (MapLibre Native's own long press can't be turned off), MapLibre's
own `flyTo` for big moves (a frame-by-frame flight left MapLibre Native on coarse tiles), the camera clamped where
MapLibre clamps its own (`clampCenterY`, `minZoomFor`), the web map's loaded-style check, and the iOS pinch fixes.

## Where it came from (2026-12-09)

AtlasTastic's copy of How Big?'s map code (`src/shared/map`), generalized there first as the plan said (many pieces, a
piece dragged from the UI thread, a static source beside the animated one), then moved here with AtlasTastic switched to
it in the same pass. What changed on the way:

- **A map of sources, not of pieces.** AtlasTastic's `GameMap` had a prop for each thing it drew (`board`, `placed`,
  `loose`, `held`, `names`, `lines`) and its layers' look built in. `MapSurface` takes `sources`: each a GeoJSON source,
  static (`data`) or set from the UI thread (`animatedData`), with its MapLibre layers. The board's look stays in
  AtlasTastic (`gameMapProps.ts`'s `boardLayers` and `boardSources`), as How Big?'s two places will stay in How Big?.
- **The web map syncs by difference** (`syncSources.ts`, tested against a stand-in map): a source's data is sent to
  maplibre-gl's worker only when it's a new object (AtlasTastic's sent every source on any change), a layer given anew
  is updated (paint, layout, filter, zoom range), what's no longer listed is taken away, and the layers are kept in the
  order listed. A new style starts a new record (`newSynced`), since it drops them all.
- **On native, a source's layers are its direct children:** MapLibre's source hands each child its id
  (`cloneReactChildrenWithProps`), so a component in between gets the id instead of the layer.
- **`useMapStyle` returns the style untrimmed**, or How Big?'s one blank style per color (AtlasTastic made a new blank
  one when a slow fetch then failed, redrawing the map). Each app trims it in a `useMemo` of its own; AtlasTastic's
  `boardStyle` took its old built-in trimming. `lastLabelsStart` and `withoutLabels` are How Big?'s.
- **`copy-maplibre-worker`** is a command of the package's (`bin/`), run from the app's folder by its `postinstall`, in
  place of each app's `scripts/copy-maplibre-worker.mjs`.
- **Tests:** How Big?'s Mercator and camera tests (`mercator.test.ts`, `camera.test.ts`, from its `useMapGestures`
  tests), its sphere tests on made-up shapes, AtlasTastic's sphere and screen tests, both apps' style tests and How
  Big?'s style hook tests (rendered with `test-renderer`, no React Native needed), and the new `syncSources` tests.
  How Big?'s sphere tests on real places (Texas, Russia, Antarctica) need its outlines; they come with its move.

## Entries and resolution

- **`.` (`src/index.ts`):** everything. Its `exports` send `react-native`, `browser` **and `node`** to `src/`, so Metro
  reads the source and picks `MapSurface.web.tsx` and `useWheel.web.ts` on the web. `node` is there for Expo's server
  render of a web page, which matches only `node` (`@expo/cli`'s `withMetroMultiPlatform`): without it the server render
  took `dist/`, which tsup builds from the native files, and MapLibre Native's `codegenNativeComponent` failed there
  ("is not a function", a 500 for every page). Plain Node can't load the root entry anyway (it needs React Native).
- **`./geo` (`src/geo/index.ts`):** the geo math alone, built to `dist/geo` for plain Node: nothing it reaches imports
  react, react-native or MapLibre.
- **polylabel 2 ships ES modules only.** The built `dist/*.js` `require` it, which Node 22.12+ allows. Jest's CommonJS
  runtime doesn't, so `jest.config.cjs` sends polylabel and tinyqueue through ts-jest with `allowJs`. Its types come from
  `@types/polylabel`, a dependency rather than a dev one: an app's TypeScript reads `src/geo/sphere.ts` through the
  `react-native` condition, where a declaration file of the package's own isn't in its program.
- **The CSS import** in `MapSurface.web.tsx` is declared in `src/types/css.d.ts` for this package's own typecheck; apps
  declare `*.css` themselves (AtlasTastic's `src/types/css.d.ts`, How Big?'s through Expo's types).

## How Big?'s move (2026-12-20, released in 0.6.0)

Done with the globe (Jay: "apply this to How Big? With the globe / flat map setting and everything", then "Full move,
surface too"): How Big? uses this package's `MapSurface` and geo math, through yalc until 0.6.0
(How Big?'s `.claude/CLAUDE.md`, "The globe"). What came here for it, all in the README:

- **Flights** (`flight`, `flying`, `onLanded`; `useMapFlight.ts`, not exported): MapLibre's own `flyTo` for long moves,
  landing on a timer (`flightMs`; MapLibre Native's camera command resolves at once), retargeted mid-air keeping its
  landing time. On native it goes through the same animated `stop` as the jumps (easing `'fly'`); on the web a jump
  queued before a flight began is dropped (the epoch How Big? kept as `flightEpoch`, now inside `MapSurface.web.tsx`).
  Started through `whenIdle`, as AtlasTastic's were.
- **The map capture** (`captureRef`, `MapCapture`): `createStaticMapImage` on native, the canvas read in a `render`
  event on the web.
- **`withLayerSlot` and `withClearBorders`**, How Big?'s `withPlacesSlot` and borders trim. A layer's `beforeId` must
  never change once it's on the map (How Big?, 2026-12-10): MapLibre React Native 11.5 on Android crashes when it does
  (set to none, `MLRNLayer.setBelowLayerID` runs `addBelow(mBelowLayerID!!)` on null; set to another id while a new
  style loads, `MLRNMapView.waitForLayer` can read `style!!` before it's there). Google Play rejected How Big? 1.0.0
  for it.
- **The glide and the halo** (`useMapGlide`, `GlobeHalo`, `haloBox`), from AtlasTastic, so both apps share them.
  AtlasTastic's own copies went on 2026-12-21, when it moved onto these.
- **Stayed in How Big?:** `MovedPlaceShape` and `MovedPlaceName` (a shape that moves every frame drawn by the app as an
  SVG path, since MapLibre takes new GeoJSON in the background and lagged the camera: How Big?, 2026-12-11), and
  `mainLandmass.ts`, `simplifyShape.ts`, `computeArea.ts` and `outlineSnap.ts`. They follow the camera's projection
  through this package's `projectToScreen`. Bring them here when another app needs them.
- How Big?'s `postinstall` is now `patch-package && copy-maplibre-worker`, which changed its fingerprint; it needed a
  new build for the globe anyway.

## The globe (2026-12-18, 0.3.0)

Jay, in AtlasTastic: "Could the map be on an actual globe instead of a flat atlas, therefore fixing the effect where the
further north you are the bigger everything looks? For this and How Big, a virtual globe would actually be pretty
cool", then "Yes, prototype it". The README's "The globe" has the API. What's behind it:

- **The web, and the phones on MapLibre Native's globe pre-release** (2026-12-20, released in 0.5.0). maplibre-gl 6.22 has
  the globe (`setProjection`). Released MapLibre Native (6.31.0, under maplibre-react-native 11.5.2) has none, and its
  globe pull request (maplibre/maplibre-native#4533) has no release date, but it ships pre-releases for iOS and Android
  together, `2026.11.2-globe`, which maplibre-react-native 11.5.2 builds against with no native changes when the app's
  config plugin picks it (`nativeVersion`: the README's "The globe"). With it, a globe start camera sets the style's
  `projection` to `vertical-perspective` on native (`MapSurface.tsx`), and `minZoom` -4 on iOS (Android's map goes
  below zoom 0 on its own and logs an error for a minimum under 0, 2026-12-21). On released MapLibre Native
  the style's projection does nothing, so apps there give the phones flat cameras. AtlasTastic runs on the
  pre-release (its CLAUDE.md, "MapLibre Native's globe on the phones").
- **The native camera moves on the UI thread** (2026-12-20): Reanimated's animated props set the `Camera`'s `stop`
  (`StopCamera` spreads it into `Camera`, `AnimatedCamera` wraps that), where it was jumped from the JavaScript thread,
  which a screen being built held for over a second. Reanimated needs the native view through `getAnimatableRef`,
  which maplibre-react-native 11.5.2's `Camera` doesn't give, so an app patches it in (AtlasTastic's
  `patches/@maplibre+maplibre-react-native+11.5.2.patch`, the same Proxy its `GeoJSONSource` uses). Without the patch
  Reanimated can't find the view. `mapLibrePadding` (exported) is the padding both surfaces hand MapLibre for a globe
  camera's offset.
- **The package ships the maplibre-react-native patch** (`patches/`, 2026-12-26; Jay, of the globe swelling near the
  poles: "Thats in all the map apps, so it should be upstream"). AtlasTastic, How Big? and ShiftingBorders had the same
  file each. An app applies it with `patch-package --patch-dir node_modules/@rific/map/patches` and drops its own. Change
  the patch here only; it's named for the maplibre-react-native version it patches, so a new one needs it made again.
  To change it, edit an app's `node_modules/@maplibre/maplibre-react-native` and, from that app, run `npx patch-package
  @maplibre/maplibre-react-native --patch-dir ../React-Native-Map/patches --exclude
  '(android/build|ios/build|\.cxx|package\.json$)'`. A new native prop goes in `MapViewNativeComponent.ts` in `src`,
  `lib/commonjs` and `lib/module` alike.
- **The poles on iOS** (in that patch, 2026-12-26): `mapLibreZoom` goes under 0 near a pole, and
  `MLNAltitudeForZoomLevel` clamps its zoom to 0 (`Projection::getMetersPerPixelAtLatitude`), so the globe swelled there.
  `altitudeFromZoom` in `MLRNMapView.m` doubles the height for each level under 0. The web and Android take the zoom as it is.
- **`vertical-perspective` throughout**, not maplibre-gl's `globe`, which is that from zoom 0 to 11 and turns into Web
  Mercator from 11 to 12: the math (`src/geo/globe.ts`) follows one projection at every zoom. How it looks zoomed far
  in (up to `MAX_ZOOM` 16) wasn't checked.
- **The math is MapLibre's** (`vertical_perspective_camera_math.ts` and `globe_utils.ts` in maplibre-gl's source): the
  globe's radius `worldSize / 2π / cos(centerLat)` (the latitude clamped at 85.051129°), the camera
  `0.5 / tan(fov / 2) · height` from the middle of the map (fov 0.6435011087932844), the sphere turned by the middle's
  latitude and longitude, and padding as a shift of the picture's middle (`getCenterOffset`, the projection matrix's
  [8] and [9]: a pure 2D move). Checked against maplibre-gl's own `map.project` in AtlasTastic's web dev server
  (2026-12-18, through a temporary `globalThis` hook in the yalc copy, since removed): within 0.007 points on the near
  side at zoom 1.3, exact to the hundredth at zoom 8, with the pole in view, and with an offset.
- **A globe camera's `zoom` is the globe's size** (MapLibre's over the equator): MapLibre's zoom scales the globe by
  1 / cos of the middle's latitude, so with its zoom held a pan north swells the globe. `mapLibreZoom` turns one into
  the other for `jumpTo`, and the web map's `minZoom` is -4 so a globe camera over a pole can get small.
- **`offset`** is MapLibre's padding: the globe is always drawn round the camera's middle, and with no offset that's the
  screen's middle, so a board can't be framed in a room near the top of the screen (AtlasTastic's loadout, over its
  frosted sheet, showed the globe behind the sheet). `globeFitCamera` sets one; `MapSurface.web.tsx` hands it to
  `jumpTo` as padding (`paddingOf`, twice the offset on one side).
- **Pans** follow MapLibre's globe (`computeGlobePanCenter`): east and west by 1 / cos(latitude), eased from zoom 7 to 3
  to stop at 60°; the middle no further north or south than Web Mercator's edge, where the tiles stop. MapLibre fills
  the polar caps past it.
- **Round the back:** `globeToScreen` puts a hidden place on the rim, so `projectPolygons` and the hit tests keep working
  for an outline over the horizon. `globeFromScreen` gives a point off the globe the nearest point of its rim.
- **Renamed** for it, the flat functions behind the dispatchers: `mercatorToScreen`, `mercatorFromScreen`,
  `mercatorMinZoom`, `mercatorFitCamera`, `mercatorWorldCamera`, `mercatorLerpCamera` and `mercatorBoundsInView` (from
  AtlasTastic's Find) in `mercator.ts`; the public names (`projectToScreen` and the rest) are in `projection.ts` and
  dispatch by the camera. `zoomAround`'s last argument is the camera it zooms from (it was nothing: always flat).
- **For How Big?**: a Flat or Globe setting, flat by default, since its surprise is Mercator's swelling (Jay hasn't
  decided). Its own copy of the camera code would move here first (its move, above).

## Borders and rivers without a new style (2026-12-19, released in 0.4.0)

For AtlasTastic's one map behind the whole app (its `MapStage`), which shows a loadout's pick with the style's borders and rivers and a game's board without them, one map kept while screens hand it on. A new style reloads the map on both platforms (`setStyle(..., { diff: false })` on the web, a new `mapStyle` on MapLibre Native), so the parts come and go as layers instead:

- **`styleSource` sources** (`mapSources.ts`, `isStyleSource`): `{ id, styleSource, layers }`, layers drawn from one of the style's own sources (its vector tiles) by the style's name for it, their `source-layer` kept (`MapLayer` now omits only `source`). On the web `syncSources` adds them with `source: styleSource`, only while `map.getSource(styleSource)` exists (the blank fallback has none), and takes them away like any other listed layer; the style's source stays. On iOS and Android `MapSurface.tsx` renders each as a `<Layer source=... afterId=...>` straight under the `Map`, chained from the style's last layer up, so they sit over the style and under the app's GeoJSON layers whenever either comes; one whose source the style hasn't got is left out.
- **`styleLayersOf(style, part)`** (`useMapStyle.ts`, `StylePart` `'boundaries' | 'rivers'`): exactly the layers `withoutBoundaries` or `withoutRivers` takes out, as style sources grouped by the style's source, in the style's order. `withoutRivers` drops the `river` class from the water fill rather than a layer, so the rivers' part copies each `water` fill layer with that class alone (`<id>-river`). List them only with a style trimmed of the same part: their ids are the style's own.
- **The web follows a new shared value:** the camera's reaction and each animated source's took `[map]` as their dependencies, so a new `camera` or `animatedData` object was never followed. They're `[map, camera]` and `[map, animatedData]`: AtlasTastic's stage hands one map each screen's piece in hand in turn.

Tests: `syncSources.test.ts` ("a style source's layers"), `mapStyle.test.ts` (`styleLayersOf`). README: the source kinds and `styleLayersOf`.

**A new style on Android** (2026-12-22, released in 0.6.1; AtlasTastic on a Stylo 6): maplibre-react-native puts back only GeoJSON sources, with their layers, once a new style has loaded, so a style-source layer was gone after a change of style (AtlasTastic's terrain, borders and rivers); and changing a mounted layer's `afterId` in the same commit as the style throws `CannotAddLayerException`, which closes the app to white. So on Android `MapSurface` takes the style-source layers off while a new style loads and makes them afresh for each one (`loaded`, set by the map's style-loaded event, and the `Fragment`'s key). iOS and the web put them back themselves. Checked on the Stylo: Vivid, Muted, Vivid on the globe and flat, nothing thrown.

## Space and stars (2026-12-21, released in 0.6.0)

AtlasTastic's black space (its CLAUDE.md, "Space and one globe"): `MapSpace` gained `haloStrength` (the halo's
opacity scaled, capped at 1: AtlasTastic's blue atmosphere is 3.6) and `stars` (`SpaceStars.tsx`, from
`geo/stars.ts`'s `starLayers`, seeded so the field never changes). Both are drawn by `MapSurface` from `space`, never
exported as components. On Android the halo is drawn over the map, since nothing in the window shows through MapLibre
Native's surface there, and fades out while the globe moves (`useRestingBox` in `GlobeHalo.tsx`). Never an SVG mask: Android 10 draws
one on the CPU, the size of the screen for each path, which froze ShiftingBorders for up to 4 seconds at launch and on a pick
(a Stylo 6, 2026-12-27; 0.4 to 0.75 s without it). Tests: `stars.test.ts`.

**Android's stars are behind the globe too** (2026-12-29; Jay, on AtlasTastic: "The stars disappear and then reappear when
navigating around AtlasTastic, which they should just stay"). They were drawn over the map with those on the globe left out,
so they faded out whenever the globe grew, shrank or moved, and were worked out and painted again each time it came to rest.
Now the native map paints them itself, on the surface under it that shows the space's color (`MLRNSpaceView` in the patch),
once: `MapSurface` hands it `starNumbers(width, height)` as `spaceStars`, the very field `starLayers` draws on iOS and the web.
- No opacity in the window fades that surface, so while `haloShown` is 0 (a splash's picture over the globe) no stars are handed
  over, and the native view fades the first ones in over 0.3 s.
- The stars over the map also kept Android from taking the window for empty (AtlasTastic's CLAUDE.md, "Leaving a game on
  Android"), so a cover too faint to see is over a globe in their place (`COVER` in `MapSurface.tsx`).
- **It's native: an app needs a new Android build**, and the fingerprint doesn't change with it (expo's counts
  maplibre-react-native's `package.json`, not its code), so an update sent over the air to an older build is taken, and has no
  stars. Build before any update.
- **Checked** on an Android emulator (2026-12-29, AtlasTastic's release build, light mode, beside one on 0.9.3): the stars come in
  as the splash's picture goes, and are all there on Home, a setup screen, a board and halfway through a flight; on 0.9.3 there
  were none in any still there, even with Home at rest for 25 s. The emulator was too slow to say anything about speed. Not on a
  real phone, nor in How Big? or ShiftingBorders. Test: `stars.test.ts` (`starNumbers`).

**The dark ring round the globe on Android** (Jay, 2026-12-23, on a picture of AtlasTastic's Home on the emulator): MapLibre
Native draws the globe's edge a pixel or two short of its rim there, unsmoothed, and the halo over the map started right at
the rim, so black space showed between them, one or two pixels nearly all the way round. `HALO_RING_STOPS` comes in from 98.6% to 99.4% of the globe's radius now. iOS
and the web draw the halo under the map, solid behind the globe, so they never had it. Seen gone on
the emulator (2026-12-23). Test: `halo.test.ts`.

## The ground (2026-12-22, released in 0.7.0)

AtlasTastic's map in color, brought here for How Big? (Jay: "I want to update HowBig? to use the globe, with the same
map settings and everything"), so neither app has a copy of its own. `ground.ts`: `GROUNDS` (Vivid and Muted, Jay's
names), `groundStyle`, `terrainSources`, `groundSpace`, `SPACE` and `MAP_INK`, all in the README (The ground).

- **The terrain goes under the style's own water**, by way of a hidden slot under it (`TERRAIN_SLOT`), rather than
  AtlasTastic's water drawn a second time over the picture. It needs a style source's layer to take a `beforeId` on
  iOS and Android, which `placeStyleLayers` (`styleLayers.ts`) does; the web always could. The slot is there in Muted
  too, and the terrain with it, hidden, so no mounted layer's place ever changes (Android).
- **The sea floor** (2026-12-23, for 0.8.0, `seaFloor.ts`, `useSeaFloor.ts`; Jay: "I wonder if the oceans should get some
  texture instead of all the same blue", then "The stronger one" of two mock-ups):
  - **The picture** is `assets/sea-floor.db` (1 MB), 85 tiles of 512 points to zoom 3 in one PMTiles archive, painted in
    Vivid's own blues from NOAA's ETOPO1 depths (public domain) by `scripts/build-sea-floor.py` (its header has how to run
    it; it takes about 5 seconds with its depths cached). It's clear over the land and at the coasts.
  - **Built in, not a server's:** MapLibre Native reads a `pmtiles://file://` url by itself (also at a path with a space in
    it, where expo-updates keeps an update's files on iOS), and the web through the `pmtiles` package (`readPMTiles.web.ts`,
    which fetches the whole file once). It's named `.db` since Metro and Jest take that ending as an asset in every Expo app;
    `.pmtiles` would need setting up in each.
  - **The water under it is the coasts' light blue** (`Ground.shallows`, which the script checks against its own ramp), so
    the two meet with no seam, and the rivers are too. From zoom 5.5 to 8 the picture fades out and the water goes to the
    plain deep blue.
  - **The open sea** (below) moved from under the water to over it, in the deep blue, so that a sea floor still on its way
    leaves a deep sea and not a light one. It's gone by zoom 5.5, before its boxes could show.
  - **What went wrong first:** a starburst at the pole (the globe's cap is the last row of the map's tiles, at 85 degrees,
    stretched: the depths level out toward it, from 78 since 2026-12-26: from 82 it was a smooth disc on the Arctic), and faint seams between tiles zoomed in (WebP at quality 62; 85 now).
  - **Android's copy is in the app's own files** (`rific-map/sea-floor-<hash>.db`, `expo-file-system`), not the cache
    `expo-asset` copies it to: the system may empty that while the app runs, and MapLibre opens the file again for each new
    style. With it gone, Muted back to Vivid left the sea plain and the coasts in squares (the emulator, 2026-12-23, its
    cache emptied to make room for an install).
  - Seen on the iOS simulator (the globe and Flat, Vivid and Muted, a flight round 12 places with no flash) and on the web.
    And on an Android emulator, in AtlasTastic (2026-12-23): both maps, both grounds and back, with the cache emptied.
    Tests: `seaFloor.test.ts`, `useSeaFloor.test.ts`.
- **The South Pole's ice** (2026-12-26, `poleIce.ts`; Jay: "Is there anything we can do to fix this seam?"): the globe's
  cap is the tiles' last row, at 85 degrees, stretched to the pole, which drew a starburst of the terrain picture and a blue
  wedge of the Ross Ice Shelf (water in the tiles). A picture there would be stretched the same way, so ice in one color
  covers that row. A plain cap showed as a disc ("it doesnt match the surrounding texture"), so the texture fades into it
  over 48 bands from 73 degrees south, under the water (`POLE_ICE`), with only the last strip over the water (`POLE_CAP`).
  Since 2026-12-28 the bands are rings side by side, not each reaching the pole, and in the basemap's own tiles rather than
  one tile at every zoom: MapLibre cuts its tile masks again at each layer in other tiles than the last. How Big?'s globe on a
  Stylo 6 went from 14 to 20 fps. The open sea stays one tile (its reason is below), which is two of those switches.
  `cover.poleIce` is the relief's own ice as drawn there, not white. In both grounds. Seen in Vivid on the web and the iOS
  simulator; not in Muted, nor on Android. Test: `ground.test.ts`.
- **The open sea over the water** (under it until 0.8.0; 2026-12-23, `openSea.ts`; Jay, on AtlasTastic's globe: "a bit of a flicker in the
  globe when choosing a game"): as MapLibre Native goes from one level of the style's tiles to the next, the water has
  been missing from part of the globe for a frame or two, and the terrain picture's white sea showed there. `groundStyle`
  puts a layer in the deep sea's color over the terrain, in both grounds: 2,049 boxes at least a
  quarter of a degree from any land (`src/data/open-sea.json`, made by `node scripts/build-open-sea.mjs` from How Big?'s
  countries, not a `package.json` script), one tile at every zoom, so it has no level to change. The boxes meet and never
  overlap: MapLibre cuts out what two shapes in one feature share, which drew white lines across the sea in a first try.
  A strip along every coast can still go white for that frame. Tests: `openSea.test.ts`, `ground.test.ts`.
- **Ice, woods and parks move under the terrain** in Vivid: Positron draws them over its water, and the ice hid the
  relief of Greenland and Antarctica.
- **Borders** (`Ground.borders`, `withClearBorders`' second argument): Positron's 70% grey is 1.2:1 on the terrain's
  greens and sands. Countries are 42% grey and states 56%: one grey for both made a web of Africa and Europe at a
  continent's zoom.
- **`SpaceStill`** is the space for an image of the map (How Big?'s Share), since the stars and the halo are drawn
  beside the map. `starLayers` takes a `hole` for it.
- **AtlasTastic's move onto it** is its own session's: its `GROUNDS.color` and `gray` are `vivid` and `muted` here, its
  `groundStyle` (`boardStyle.ts`), `terrainParts` (`terrain.ts`) and `GameMap`'s `space` go, and its board's ground goes
  under the style's `water` instead of its `water-over-terrain`. Its `missed` ink and `previewWater` stay its own.
- Tests: `ground.test.ts`, `styleLayers.test.ts`, and the hole in `stars.test.ts`.
- **The halo and the stars' hole fade through a flight** (`useRestingBox`'s `flying`, from `MapSurface`'s): `camera`
  already holds the landing while MapLibre flies, so the halo jumped to the landing's size round a globe still small
  (How Big?'s opening, and its rolls onto a whole globe). On every platform it now fades out where the globe was and in
  where it lands. Seen on the web, not yet on Android; AtlasTastic's flights get it too when it takes this version.
- **The camera's `stop` must be in its first animated props** (`MapSurface.tsx`, `flightStop`; found in How Big? on the
  iOS simulator). About half a second after the camera settles, Reanimated hands the last value back to React: as a
  plain prop only if it was a key of the animated props' first value, else inside `style`. A map made with a flight
  already waiting (How Big?'s launch, when the style loads after the pair) had none, `{}`, so `StopCamera` got no `stop`
  and the next React render sent the native camera one with no center, zoom or padding: the globe dropped by half the
  difference of its paddings (31 points in How Big?) until the camera next moved, off the place the app draws over it and with the glow
  thick above and hidden below. `flightStop` now starts as a jump to where the map starts, and is cleared at mount when
  there's no flight. Proven by holding the style back 3 seconds and logging every stop the native camera took: the empty
  one came as Settings opened before the change, and never after it. An app with no flights (AtlasTastic) always had it.

## Commands

`npm run verify` runs lint, tests (Jest with the fleet's 70% coverage floor), the typecheck and the build. Try a change
in an app through yalc, always (Jay, 2026-12-18: "I prefer to ALWAYS use yalc"): `yalc publish` here, `yalc add
@rific/map` and `npm install` in the app, then `npm run build && yalc push` here after each change. Never a packed
tarball or `npm link`.

## Release

**Renamed from `@tastic/map`** (Jay, 2026-12-30: `@tastic` is the games' namespace, and Shifting Borders isn't a game). The
versions below up to 0.9.5 went out under the old name. No copy is kept going under it. Android's copy of the sea floor
moved from `tastic-map/` to `rific-map/` with it. 0.9.6 (2026-12-30) is the first on npm as
`@rific/map`, the same code as 0.9.5, and all three apps are on it. What's left of the rename is at the top of `TODO.md`.

On npm since 2026-12-09, on GitHub at `jayrdeaton/React-Native-Map` (`React-Native-Game-Map` until 2026-12-30; public, homepage the npm page). Jay
published 0.1.0 by hand, added the repo (workflow `publish.yml`) as its trusted publisher, and released 0.1.1 through it
(a version bump only, published with provenance). Now `npm run release:minor` (or patch) pushes a tag and `publish.yml`
publishes it. 0.2.0 (`onReady`), 0.3.0 (the globe, 2026-12-18), 0.4.0 (the style's own sources, 2026-12-19) and 0.5.0 (the globe on MapLibre Native's pre-release and the camera on the UI thread, 2026-12-20) went out that way. 0.6.0
(2026-12-21, with How Big?'s move and the space and stars, above) is AtlasTastic's map in color too: `MapLayer` takes `raster` layers from a `styleSource`, and
`onReady` fires for each new style, where it fired once in all. 0.6.1 (2026-12-22) is Android's fix for a new style,
above. 0.7.0 (2026-12-22) is the ground, `SpaceStill` and the halo's fade through a flight, above; not tried on Android
or a real phone when it went out. 0.7.1 (2026-12-23) is the open sea under the water, above, seen on the iOS
simulator only when it went out. 0.8.0 (2026-12-23) is the sea floor, `useSeaFloor` and the halo's start just inside the
globe's edge (no dark ring on Android), above, seen on the iOS simulator, an Android emulator and the web when it went
out, not on a real phone. 0.9.0 (2026-12-26) is the maplibre-react-native patch shipped here, with the poles' fix on iOS,
the South Pole's ice and the North Pole's longer fade, above, seen on the iOS simulator (the fade on the web only), not on
Android or a real phone. All three apps take it from here.
0.9.4 (2026-12-29) is Android's stars behind the globe, above, seen on an Android emulator, not on a real phone. It's native: each app
needs a new Android build with it.

## Working rules

Never commit, push, tag, publish, run `npm version` or edit `version` unless Jay asks in that moment. No em dashes or
en dashes. Update the README's tables in the same change as any export. Keep this file current.
