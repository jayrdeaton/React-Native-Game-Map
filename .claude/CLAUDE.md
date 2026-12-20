# CLAUDE.md

This file provides guidance to Claude Code when working in this repository.

# @tastic/map

True-size maps on MapLibre for React Native and the web: the map the app moves itself (`MapSurface`), the style hook
and trims (`useMapStyle`), the web's wheel (`useWheel`), and the geo math under them (`src/geo`). The README is the API.
Users: AtlasTastic (`~/Developer/AtlasTastic`) since 2026-12-09; How Big? (`~/Developer/HowBig`) moves onto it as a step
of its own (below). The plan behind it is `/Users/jay/Downloads/Plans/AtlasTastic-Plan.md`, "What it's built on".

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

## How Big?'s move (a step of its own, not started)

Mostly import swaps and deleting How Big?'s copies (the plan's table). What it needs from here first:

- **Flights:** How Big?'s `MapSurface` flies with MapLibre's own `flyTo` and drops stale jumps by flight id
  (`flightEpoch`); this one only jumps. Add a flight to the camera API, with How Big?'s `useMapFlight`.
- **The map capture** for its share image (`createStaticMapImage` on native, the canvas in a `render` event on the web).
- **Its paint transitions** (the places fading in after a flight, `*-opacity-transition`) and `beforeId` under the
  style's names, which `MapLayer` already takes (read only when a layer is added).
- **A layer's `beforeId` must never change once it's on the map** (How Big?, 2026-12-10). MapLibre React Native 11.5
  on Android crashes when it does: set to none, `MLRNLayer.setBelowLayerID` runs `addBelow(mBelowLayerID!!)` on null,
  and set to another id while a new style loads, `MLRNMapView.waitForLayer` can read `style!!` before it's there.
  Google Play rejected How Big? 1.0.0 for it (its Place names switch cleared the places' `beforeId`). How Big? now
  puts a hidden layer of its own (`PLACES_SLOT`, `withPlacesSlot` in its `useMapStyle.ts`) in every style it hands the
  map, under the names, last with names off and on the blank fallback, and its layers always go under that. Bring
  that here with the move (the trims, `fallbackStyle` and the docs saying a `beforeId` must stay put).
- **Borders you can see** (How Big?, 2026-12-11): Positron draws state and province lines (`boundary_3`) only from
  zoom 8, so a state-sized view in light mode had none, and Dark draws its borders barely off its land (1.4:1 and
  1.3:1 against Positron's 1.87 and 1.89). How Big?'s `withClearBorders` drops `boundary_3`'s `minzoom` (the tiles
  below zoom 8 carry admin level 4 alone) and grays Dark's `boundary_state` to 34% and `boundary_country_*` to 38%,
  which match Positron's contrast. A trim to bring here with the move, alongside `withoutBoundaries`.
- **A shape that moves every frame is drawn by the app, not MapLibre** (How Big?, 2026-12-11). How Big? set its moved
  place as GeoJSON from the UI thread while the camera reached MapLibre through the JS thread's `jumpTo`; MapLibre
  takes new GeoJSON in the background (Android parses it on a thread of its own, then tiles it on its workers), so
  during a pan the shape lagged the camera by a few frames and flickered, worst on Android. MapLibre's synchronous
  GeoJSON update (Android 13.6's `GeoJsonOptions.withSynchronousUpdate`, iOS's
  `MLNShapeSourceOptionSynchronousUpdate`) would do it, but maplibre-react-native 11.5.2 doesn't expose it. How Big?
  now draws it as an SVG path over the map (`MovedPlaceShape`, `movedShapePath` in its `mapFeatures.ts`,
  `react-native-svg`), projected on the UI thread from the same camera value, and its share image draws the path too.
  AtlasTastic's pieces under a drag would flicker the same way. Bring `MovedPlaceShape` here with `MovedPlaceName`
  (they share `usePlaceFade`), with `react-native-svg` as a peer.
- `MovedPlaceName`, `mainLandmass.ts`, `simplifyShape.ts`, `computeArea.ts` and `outlineSnap.ts` (the plan's table).
- Check `npx expo-updates fingerprint:generate` before sending it as an update: How Big?'s `postinstall` changes to
  `copy-maplibre-worker`, and `package.json`'s scripts feed its fingerprint.

## The globe (2026-12-18, 0.3.0)

Jay, in AtlasTastic: "Could the map be on an actual globe instead of a flat atlas, therefore fixing the effect where the
further north you are the bigger everything looks? For this and How Big, a virtual globe would actually be pretty
cool", then "Yes, prototype it". The README's "The globe" has the API. What's behind it:

- **The web, and the phones on MapLibre Native's globe pre-release** (2026-12-20, unreleased here). maplibre-gl 6.22 has
  the globe (`setProjection`). Released MapLibre Native (6.31.0, under maplibre-react-native 11.5.2) has none, and its
  globe pull request (maplibre/maplibre-native#4533) has no release date, but it ships pre-releases for iOS and Android
  together, `2026.11.2-globe`, which maplibre-react-native 11.5.2 builds against with no native changes when the app's
  config plugin picks it (`nativeVersion`: the README's "The globe"). With it, a globe start camera sets the style's
  `projection` to `vertical-perspective` on native (`MapSurface.tsx`), and `minZoom` -4. On released MapLibre Native
  the style's projection does nothing, so apps there give the phones flat cameras. AtlasTastic runs on the
  pre-release (its CLAUDE.md, "MapLibre Native's globe on the phones").
- **The native camera moves on the UI thread** (2026-12-20): Reanimated's animated props set the `Camera`'s `stop`
  (`StopCamera` spreads it into `Camera`, `AnimatedCamera` wraps that), where it was jumped from the JavaScript thread,
  which a screen being built held for over a second. Reanimated needs the native view through `getAnimatableRef`,
  which maplibre-react-native 11.5.2's `Camera` doesn't give, so an app patches it in (AtlasTastic's
  `patches/@maplibre+maplibre-react-native+11.5.2.patch`, the same Proxy its `GeoJSONSource` uses). Without the patch
  Reanimated can't find the view. `mapLibrePadding` (exported) is the padding both surfaces hand MapLibre for a globe
  camera's offset.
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

## Borders and rivers without a new style (2026-12-19, unreleased)

For AtlasTastic's one map behind the whole app (its `MapStage`), which shows a loadout's pick with the style's borders and rivers and a game's board without them, one map kept while screens hand it on. A new style reloads the map on both platforms (`setStyle(..., { diff: false })` on the web, a new `mapStyle` on MapLibre Native), so the parts come and go as layers instead:

- **`styleSource` sources** (`mapSources.ts`, `isStyleSource`): `{ id, styleSource, layers }`, layers drawn from one of the style's own sources (its vector tiles) by the style's name for it, their `source-layer` kept (`MapLayer` now omits only `source`). On the web `syncSources` adds them with `source: styleSource`, only while `map.getSource(styleSource)` exists (the blank fallback has none), and takes them away like any other listed layer; the style's source stays. On iOS and Android `MapSurface.tsx` renders each as a `<Layer source=... afterId=...>` straight under the `Map`, chained from the style's last layer up, so they sit over the style and under the app's GeoJSON layers whenever either comes; one whose source the style hasn't got is left out.
- **`styleLayersOf(style, part)`** (`useMapStyle.ts`, `StylePart` `'boundaries' | 'rivers'`): exactly the layers `withoutBoundaries` or `withoutRivers` takes out, as style sources grouped by the style's source, in the style's order. `withoutRivers` drops the `river` class from the water fill rather than a layer, so the rivers' part copies each `water` fill layer with that class alone (`<id>-river`). List them only with a style trimmed of the same part: their ids are the style's own.
- **The web follows a new shared value:** the camera's reaction and each animated source's took `[map]` as their dependencies, so a new `camera` or `animatedData` object was never followed. They're `[map, camera]` and `[map, animatedData]`: AtlasTastic's stage hands one map each screen's piece in hand in turn.

Tests: `syncSources.test.ts` ("a style source's layers"), `mapStyle.test.ts` (`styleLayersOf`). README: the source kinds and `styleLayersOf`. **Not checked on a phone:** MapLibre Native's `Layer` with a style source and `afterId`, and what it does when the style changes under it (light to dark). Through yalc in AtlasTastic; not released.

## Commands

`npm run verify` runs lint, tests (Jest with the fleet's 70% coverage floor), the typecheck and the build. Try a change
in an app through yalc, always (Jay, 2026-12-18: "I prefer to ALWAYS use yalc"): `yalc publish` here, `yalc add
@tastic/map` and `npm install` in the app, then `npm run build && yalc push` here after each change. Never a packed
tarball or `npm link`.

## Release

On npm since 2026-12-09, on GitHub at `jayrdeaton/React-Native-Game-Map` (public, homepage the npm page). Jay
published 0.1.0 by hand, added the repo (workflow `publish.yml`) as its trusted publisher, and released 0.1.1 through it
(a version bump only, published with provenance). Now `npm run release:minor` (or patch) pushes a tag and `publish.yml`
publishes it. 0.2.0 (`onReady`), 0.3.0 (the globe, 2026-12-18), 0.4.0 (the style's own sources, 2026-12-19) and 0.5.0 (the globe on MapLibre Native's pre-release and the camera on the UI thread, 2026-12-20) went out that way. AtlasTastic is on `^0.5.0`.

## Working rules

Never commit, push, tag, publish, run `npm version` or edit `version` unless Jay asks in that moment. No em dashes or
en dashes. Update the README's tables in the same change as any export. Keep this file current.
