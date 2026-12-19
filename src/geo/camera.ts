import { globeCameraAt, globePanCamera } from './globe'
import { clampCenterY, latFromMercatorY, lonFromMercatorX, type MapCamera, type MapProjection, MAX_ZOOM, mercatorX, mercatorY, type ScreenOffset, TILE_SIZE } from './mercator'
import { minZoomFor, unprojectFromScreen } from './projection'
import { wrapLon } from './sphere'
import type { LonLat } from './types'

// How gestures move the map's camera: a drag, a pinch about the fingers, a zoom about a point. From HowBig's
// useMapGestures, where the iOS pinch fixes were found (its CLAUDE.md, "Real map", Gestures). Each works on the flat
// map or the globe, by the camera's projection (for zoomAround, which makes a camera afresh, the camera it zooms from).

// The camera at `zoom` that keeps the place `focal` under the screen point (x, y): how a pinch zooms
// around the fingers, a double tap around the tap, and the web's scroll wheel around the cursor. `from` is the camera
// it zooms from: on the globe, its projection and offset are kept. Without it, the map is flat.
export function zoomAround(focal: LonLat, x: number, y: number, zoom: number, width: number, height: number, minZoom?: number, from?: Pick<MapCamera, 'projection' | 'offset'>): MapCamera {
  'worklet'
  const projection = from?.projection ?? 'mercator'
  const clamped = Math.min(MAX_ZOOM, Math.max(minZoom ?? minZoomFor(height, projection), zoom))
  if (projection === 'globe') return globeCameraAt(focal, x, y, clamped, width, height, from?.offset)
  const worldSize = TILE_SIZE * Math.pow(2, clamped)
  const centerX = mercatorX(focal[0]) - (x - width / 2) / worldSize
  const centerY = clampCenterY(mercatorY(focal[1]) - (y - height / 2) / worldSize, clamped, height)
  return { center: [wrapLon(lonFromMercatorX(centerX)), latFromMercatorY(centerY)], zoom: clamped }
}

// The camera a drag of (dx, dy) points has moved `start` to: the map follows the finger, so the camera
// moves the other way. On the globe it turns, as MapLibre's globe pans (globePanCamera).
export function panCamera(start: MapCamera, dx: number, dy: number, height: number): MapCamera {
  'worklet'
  if (start.projection === 'globe') return globePanCamera(start, dx, dy)
  const worldSize = TILE_SIZE * Math.pow(2, start.zoom)
  const x = mercatorX(start.center[0]) - dx / worldSize
  const y = clampCenterY(mercatorY(start.center[1]) - dy / worldSize, start.zoom, height)
  return { center: [wrapLon(lonFromMercatorX(x)), latFromMercatorY(y)], zoom: start.zoom }
}

// What a pinch is measured from: the place under the point between the fingers, the zoom and the
// pinch's scale then, how many fingers were down, and the camera's projection and offset.
export type PinchBase = { focal: LonLat; zoom: number; scale: number; pointers: number; projection?: MapProjection; offset?: ScreenOffset }

export function pinchBase(view: MapCamera, width: number, height: number, focalX: number, focalY: number, scale: number, pointers: number): PinchBase {
  'worklet'
  return { focal: unprojectFromScreen({ ...view, width, height }, focalX, focalY), zoom: view.zoom, scale, pointers, projection: view.projection, offset: view.offset }
}

// The camera a pinch has moved the map to: the place that was under the point between the fingers
// stays under it, zoomed by how far they've spread or closed since.
export function pinchCamera(base: PinchBase, focalX: number, focalY: number, scale: number, width: number, height: number, minZoom?: number): MapCamera {
  'worklet'
  return zoomAround(base.focal, focalX, focalY, base.zoom + Math.log2(scale / base.scale), width, height, minZoom, base)
}
