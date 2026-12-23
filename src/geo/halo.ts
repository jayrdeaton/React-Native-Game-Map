import { globeRimRadius } from './globe'
import type { MapCamera } from './mercator'

// Where the globe's halo goes (GlobeHalo), as plain math.

// How far the halo reaches past the rim, as a share of the globe's radius on the screen: a thin atmosphere, thicker
// as the globe grows.
export const HALO_REACH = 0.14
// The halo's strength at the rim and how it fades out over its reach: eased, so its outer edge never shows.
const FADE: readonly (readonly [number, number])[] = [
  [0, 0.2],
  [0.2, 0.12],
  [0.45, 0.05],
  [0.75, 0.012],
  [1, 0]
]

// The gradient's stops across the halo's whole radius (offset, opacity): solid inside the rim, under the globe, then
// fading out over its reach.
const INNER = 1 / (1 + HALO_REACH)
export const HALO_STOPS: readonly (readonly [number, number])[] = [[0, FADE[0][1]], ...FADE.map(([at, opacity]) => [INNER + (1 - INNER) * at, opacity] as const)]
// The same, clear inside the rim: for a halo drawn over the map. It comes in just inside the rim rather than at it, from
// these shares of the globe's radius: Android draws the globe's edge a pixel or two short of where it is, with nothing to
// smooth it, and the bare space between was a dark ring round the globe (Jay, 2026-12-23).
const CLEAR_TO = 0.986
const FULL_FROM = 0.994
export const HALO_RING_STOPS: readonly (readonly [number, number])[] = [[0, 0], [INNER * CLEAR_TO, 0], [INNER * FULL_FROM, FADE[0][1]], ...HALO_STOPS.slice(1)]

export type HaloBox = { x: number; y: number; size: number }

// Where the halo goes on the screen for a camera: a square round the globe's middle (the camera's middle, moved by its
// offset), as wide as the rim and the reach either side. None once the globe covers the screen, where its rim is off it.
export function haloBox(camera: MapCamera, width: number, height: number): HaloBox | null {
  'worklet'
  const rim = globeRimRadius(camera.zoom, height)
  const x = width / 2 + (camera.offset?.x ?? 0)
  const y = height / 2 + (camera.offset?.y ?? 0)
  if (rim >= Math.hypot(Math.max(x, width - x), Math.max(y, height - y))) return null
  return { x, y, size: 2 * rim * (1 + HALO_REACH) }
}
