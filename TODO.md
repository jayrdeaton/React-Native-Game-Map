# TODO

## Rename to `@rific/map` (decided by Jay, 2026-12-30, nearly done)

It was `@tastic/map`, the games' namespace, though nothing in it is only for games. `@rific/map` 0.9.6 is on npm since 2026-12-30, the repo and folder are `React-Native-Map`, and AtlasTastic, HowBig and ShiftingBorders are on it. Left:

- **`npm deprecate @tastic/map "Renamed to @rific/map"`:** Jay runs it, since npm asks for his two-factor code.
- **Tastic-Starter** lists the map among its `@tastic` packages (`src/demos/packages.ts`, `README.md`). It should come out there, and go in Rific-Starter's list.
- **The GitHub repo** still has the topic `game-development`.

## Code review of the apps (2026-12-24)

This file is new. From the 2026-12-24 review of the eleven released apps: this is the share of it that lands in this package. Each app's TODO.md has its own half under "Code review (2026-12-24)". Found by reading the apps' code and checked against this repo's `src` the same day. Nothing was run on a device.

- **Country data.** AtlasTastic's data build reads HowBig's `src/data/countries-10m.json` across repos (reported). The source file needs a home both apps depend on, and this package is one candidate.
- **Gesture hook.** The geo math is here (`src/geo/camera.ts`), but no hook. AtlasTastic has three gesture cores (`src/games/puzzle/usePuzzleGestures.ts`, 691 lines, `src/games/place/usePlaceGestures.ts`, 432, and `src/games/find/useFindGestures.ts`, 212) and HowBig a fourth (`src/hooks/useMapGestures.ts`, 377), which is the only one that handles Safari's trackpad pinch and so the one to start from.
- **Landmass grouping.** HowBig's `src/geo/mainLandmass.ts:47-54` handles the antimeridian, and `nearby()` in AtlasTastic's `scripts/landmass.mjs` doesn't. One shared helper would keep the two apps in step.
- **Map attribution.** HowBig's `src/components/MapAttribution.tsx` and AtlasTastic's `src/shared/map/MapCredit.tsx` do the same job (reported).
- **MapLibre patch.** This package ships it now (`patches/`, 2026-12-26), with the iOS pole fix. Released in 0.9.0 and HowBig is on it. AtlasTastic and ShiftingBorders take it from here too now.
- **`textShade`.** AtlasTastic's `src/shared/textShade.ts` and HowBig's `src/utils/textShade.ts` are duplicates. Both are the map apps, so one copy may belong here.
