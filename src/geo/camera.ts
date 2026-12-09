import { clampCenterY, latFromMercatorY, lonFromMercatorX, type MapCamera, MAX_ZOOM, mercatorX, mercatorY, minZoomFor, TILE_SIZE, unprojectFromScreen } from './mercator'
import { wrapLon } from './sphere'
import type { LonLat } from './types'

// How gestures move the map's camera: a drag, a pinch about the fingers, a zoom about a point. From HowBig's
// useMapGestures, where the iOS pinch fixes were found (its CLAUDE.md, "Real map", Gestures).

// The camera at `zoom` that keeps the place `focal` under the screen point (x, y): how a pinch zooms
// around the fingers, a double tap around the tap, and the web's scroll wheel around the cursor.
export function zoomAround(focal: LonLat, x: number, y: number, zoom: number, width: number, height: number, minZoom?: number): MapCamera {
  'worklet'
  const clamped = Math.min(MAX_ZOOM, Math.max(minZoom ?? minZoomFor(height), zoom))
  const worldSize = TILE_SIZE * Math.pow(2, clamped)
  const centerX = mercatorX(focal[0]) - (x - width / 2) / worldSize
  const centerY = clampCenterY(mercatorY(focal[1]) - (y - height / 2) / worldSize, clamped, height)
  return { center: [wrapLon(lonFromMercatorX(centerX)), latFromMercatorY(centerY)], zoom: clamped }
}

// The camera a drag of (dx, dy) points has moved `start` to: the map follows the finger, so the camera
// moves the other way.
export function panCamera(start: MapCamera, dx: number, dy: number, height: number): MapCamera {
  'worklet'
  const worldSize = TILE_SIZE * Math.pow(2, start.zoom)
  const x = mercatorX(start.center[0]) - dx / worldSize
  const y = clampCenterY(mercatorY(start.center[1]) - dy / worldSize, start.zoom, height)
  return { center: [wrapLon(lonFromMercatorX(x)), latFromMercatorY(y)], zoom: start.zoom }
}

// What a pinch is measured from: the place under the point between the fingers, the zoom and the
// pinch's scale then, and how many fingers were down.
export type PinchBase = { focal: LonLat; zoom: number; scale: number; pointers: number }

export function pinchBase(view: MapCamera, width: number, height: number, focalX: number, focalY: number, scale: number, pointers: number): PinchBase {
  'worklet'
  return { focal: unprojectFromScreen({ ...view, width, height }, focalX, focalY), zoom: view.zoom, scale, pointers }
}

// The camera a pinch has moved the map to: the place that was under the point between the fingers
// stays under it, zoomed by how far they've spread or closed since.
export function pinchCamera(base: PinchBase, focalX: number, focalY: number, scale: number, width: number, height: number, minZoom?: number): MapCamera {
  'worklet'
  return zoomAround(base.focal, focalX, focalY, base.zoom + Math.log2(scale / base.scale), width, height, minZoom)
}
