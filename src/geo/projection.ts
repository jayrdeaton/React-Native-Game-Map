import { globeBoundsInView, globeFitCamera, globeFromScreen, globeLerpCamera, globeMinZoom, globeToScreen, globeWorldCamera } from './globe'
import { type MapCamera, type MapFrame, type MapPadding, type MapProjection, MAX_MERCATOR_LAT, type MercatorBounds, mercatorBoundsInView, mercatorFitCamera, mercatorFromScreen, mercatorLerpCamera, mercatorMinZoom, mercatorToScreen, mercatorWorldCamera, NO_PADDING, TILE_SIZE } from './mercator'
import type { LonLat } from './types'

// The camera math the app calls, for either projection: each picks Web Mercator's (mercator.ts) or the globe's
// (globe.ts) by the camera's `projection`, or for a new camera by the projection asked for.

const RADIANS = Math.PI / 180

export function projectToScreen(frame: MapFrame, lon: number, lat: number): { x: number; y: number } {
  'worklet'
  return frame.projection === 'globe' ? globeToScreen(frame, lon, lat) : mercatorToScreen(frame, lon, lat)
}

// The place under (x, y) on the screen. On the globe, a point off it gives the nearest point of its rim.
export function unprojectFromScreen(frame: MapFrame, x: number, y: number): LonLat {
  'worklet'
  return frame.projection === 'globe' ? globeFromScreen(frame, x, y) : mercatorFromScreen(frame, x, y)
}

// The furthest out the map goes at `height` points tall: on the flat map where MapLibre stops (the world's height
// filling the map's), on the globe a third of the height across.
export function minZoomFor(height: number, projection: MapProjection = 'mercator'): number {
  'worklet'
  return projection === 'globe' ? globeMinZoom(height) : mercatorMinZoom(height)
}

// The camera that centers `bounds` in the part of the map inside `padding` and makes them fill `fill` of that part's
// width or height, whichever runs out first. On the globe, a box it can't show at once (the whole world) gets the whole
// globe.
export function fitCamera(bounds: MercatorBounds, width: number, height: number, fill: number, padding: MapPadding = NO_PADDING, projection: MapProjection = 'mercator'): MapCamera {
  return projection === 'globe' ? globeFitCamera(bounds, width, height, fill, padding) : mercatorFitCamera(bounds, width, height, fill, padding)
}

// The whole world: across the flat map, or the whole globe.
export function worldCamera(width: number, height: number, projection: MapProjection = 'mercator'): MapCamera {
  return projection === 'globe' ? globeWorldCamera(width, height) : mercatorWorldCamera(width, height)
}

// The camera `t` of the way (0 to 1) from `from` to `to`, in `from`'s projection.
export function lerpCamera(from: MapCamera, to: MapCamera, t: number): MapCamera {
  'worklet'
  return from.projection === 'globe' ? globeLerpCamera(from, to, t) : mercatorLerpCamera(from, to, t)
}

// Whether all of `bounds` is in the part of the map within `padding`: on the flat map in the copy of the world nearest
// the camera, on the globe on its near side too.
export function boundsInView(bounds: MercatorBounds, frame: MapFrame, padding: MapPadding = NO_PADDING): boolean {
  return frame.projection === 'globe' ? globeBoundsInView(bounds, frame, padding) : mercatorBoundsInView(bounds, frame, padding)
}

// How many points a degree of the globe (along a great circle) takes on the screen at latitude `lat`: on the flat map
// Web Mercator stretches it by 1 / cos(latitude); on the globe it's the same everywhere, this at the middle of the map
// and less toward the rim, so it's the most it can be. For quick checks against a shape's size before its outline.
export function pointsPerDegree(camera: MapCamera, lat: number): number {
  'worklet'
  const across = (TILE_SIZE * Math.pow(2, camera.zoom)) / 360
  if (camera.projection === 'globe') return across
  return across / Math.max(0.05, Math.cos(Math.min(Math.abs(lat), MAX_MERCATOR_LAT) * RADIANS))
}
