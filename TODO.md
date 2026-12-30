# TODO

## Rename to `@rific/map` (decided by Jay, 2026-12-30, under way)

Nothing in it is only for games, and Shifting Borders and the family globe prototype aren't games. `@tastic` is the games' namespace, so this package moves to `@rific`. No copy kept going under the old name. Jay's answers, 2026-12-30: the repo and folder become `React-Native-Map`, and `@tastic/map` is marked deprecated on npm.

- **Done here (2026-12-30, not committed):** the name in `package.json`, the lockfile, the README, the source and the tests. `package.json`'s links already point at `react-native-map`. `npm run verify` passes.
- **Next, publish `@rific/map`.** It's a new name on npm, so run `jrd npm init` here: it publishes the first version and has npm trust the renamed repo's `publish.yml` for later ones. It needs a clean working directory, so commit the rename first.
- **The apps on it:** AtlasTastic, HowBig and ShiftingBorders. In each: the dependency, every import of `@tastic/map` and `@tastic/map/geo`, and `postinstall`'s `--patch-dir node_modules/@tastic/map/patches`. The name is in about 55, 51 and 10 files.
- **Also named in:** DistantCousins, JayDeaton-Web, TSConfig, Tastic-Starter and the GitHub profile (`jayrdeaton`), and the family globe prototype (`~/Developer/Family-Globe`: `package.json`, `src/Globe.tsx`, `src/globeState.ts`, `src/main.ts`, `README.md`).
- **The repo and folder:** the GitHub repo is `React-Native-Map` since 2026-12-30, and this repo's git remote with it. Still to do: the repo's homepage link (it's `@tastic/map`'s npm page) and `game-development` topic, and the local folder with its name in `.claude/CLAUDE.md`.
- **Last:** `npm deprecate @tastic/map "Renamed to @rific/map"`, once the three apps are off it.

## Code review of the apps (2026-12-24)

This file is new. From the 2026-12-24 review of the eleven released apps: this is the share of it that lands in this package. Each app's TODO.md has its own half under "Code review (2026-12-24)". Found by reading the apps' code and checked against this repo's `src` the same day. Nothing was run on a device.

- **Country data.** AtlasTastic's data build reads HowBig's `src/data/countries-10m.json` across repos (reported). The source file needs a home both apps depend on, and this package is one candidate.
- **Gesture hook.** The geo math is here (`src/geo/camera.ts`), but no hook. AtlasTastic has three gesture cores (`src/games/puzzle/usePuzzleGestures.ts`, 691 lines, `src/games/place/usePlaceGestures.ts`, 432, and `src/games/find/useFindGestures.ts`, 212) and HowBig a fourth (`src/hooks/useMapGestures.ts`, 377), which is the only one that handles Safari's trackpad pinch and so the one to start from.
- **Landmass grouping.** HowBig's `src/geo/mainLandmass.ts:47-54` handles the antimeridian, and `nearby()` in AtlasTastic's `scripts/landmass.mjs` doesn't. One shared helper would keep the two apps in step.
- **Map attribution.** HowBig's `src/components/MapAttribution.tsx` and AtlasTastic's `src/shared/map/MapCredit.tsx` do the same job (reported).
- **MapLibre patch.** This package ships it now (`patches/`, 2026-12-26), with the iOS pole fix. Released in 0.9.0 and HowBig is on it. AtlasTastic and ShiftingBorders still have to delete their own `patches/` file and point `postinstall` at this one. Native, so each needs a new build.
- **`textShade`.** AtlasTastic's `src/shared/textShade.ts` and HowBig's `src/utils/textShade.ts` are duplicates. Both are the map apps, so one copy may belong here.
