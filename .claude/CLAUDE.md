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

## Commands

`npm run verify` runs lint, tests (Jest with the fleet's 70% coverage floor), the typecheck and the build. Try a change
in an app from a packed build (`npm run build && npm pack`, then `npm install --no-save <tgz>` in the app), never yalc.

## Release

On npm since 2026-12-09, on GitHub at `jayrdeaton/React-Native-Game-Map` (public, homepage the npm page). Jay
published 0.1.0 by hand, added the repo (workflow `publish.yml`) as its trusted publisher, and released 0.1.1 through it
(a version bump only, published with provenance). Now `npm run release:minor` (or patch) pushes a tag and `publish.yml`
publishes it. AtlasTastic is on `^0.1.1` from npm.

## Working rules

Never commit, push, tag, publish, run `npm version` or edit `version` unless Jay asks in that moment. No em dashes or
en dashes. Update the README's tables in the same change as any export. Keep this file current.
