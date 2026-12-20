import { latFromMercatorY, lonFromMercatorX, type MapCamera, type MapFrame, type MapPadding, MAX_MERCATOR_LAT, MAX_ZOOM, type MercatorBounds, NO_PADDING, type ScreenOffset, TILE_SIZE } from './mercator'
import { wrapLon } from './sphere'
import type { LonLat } from './types'

// The globe as maplibre-gl draws it in its vertical perspective projection (MapLibre GL JS 5's globe, without the turn
// into Web Mercator its 'globe' takes from zoom 11 to 12): a sphere seen from a camera straight out from the point at
// the middle of the map, north up, not pitched. The app moves the camera itself, so these give the exact screen
// position of any point, as mercator.ts does for the flat map. MapLibre Native has no globe yet (2026-12-18), so only
// the web draws one.
//
// A globe camera's zoom is the globe's size: the zoom MapLibre would have with the camera over the equator. MapLibre's
// own zoom grows toward the poles (it scales the globe by 1 / cos of the middle's latitude so that its zoom levels match
// Web Mercator's at the middle of the map), so a camera panned north at one MapLibre zoom would swell the globe. Here
// the globe keeps its size as the camera moves, and the map is handed MapLibre's zoom (mapLibreZoom).

const RADIANS = Math.PI / 180

// MapLibre's field of view (its default fovInRadians), which sets how far the camera stands from the globe.
export const GLOBE_FOV = 0.6435011087932844

// How far a drag pans the globe east or west, as MapLibre's globe pans (computeGlobePanCenter): a degree of longitude
// takes 1 / cos(latitude) as many points near the poles, but zoomed out (from zoom 7 to 3) that's eased to stop at
// 60 degrees, which keeps a drag near a pole from spinning the globe.
const PAN_EASE_FROM_ZOOM = 7
const PAN_EASE_TO_ZOOM = 3
const PAN_LAT_LIMIT = 60

// The globe's radius in points at a camera's zoom.
export function globeRadius(zoom: number): number {
  'worklet'
  return (TILE_SIZE * Math.pow(2, zoom)) / (2 * Math.PI)
}

function zoomForRadius(radius: number): number {
  'worklet'
  return Math.log2((2 * Math.PI * radius) / TILE_SIZE)
}

// How far the camera stands from the point of the globe at the middle of the map, in points (MapLibre's
// cameraToCenterDistance): set by the field of view and the map's height alone.
export function globeCameraDistance(height: number): number {
  'worklet'
  return (0.5 / Math.tan(GLOBE_FOV / 2)) * height
}

// The zoom to hand MapLibre for a camera: a globe camera's own zoom grown by 1 / cos of its middle's latitude, as
// MapLibre scales its globe (getZoomAdjustment); a flat map's as it is.
export function mapLibreZoom(camera: MapCamera): number {
  'worklet'
  if (camera.projection !== 'globe') return camera.zoom
  const lat = Math.min(Math.abs(camera.center[1]), MAX_MERCATOR_LAT)
  return camera.zoom + Math.log2(Math.cos(lat * RADIANS))
}

// MapLibre's padding for a camera's offset (MapCamera): padding moves the picture's middle by half its difference
// either way, so twice the offset on one side. Both surfaces hand it over with every camera.
export function mapLibrePadding(camera: MapCamera): { top: number; bottom: number; left: number; right: number } {
  'worklet'
  const x = camera.offset?.x ?? 0
  const y = camera.offset?.y ?? 0
  return { top: Math.max(0, 2 * y), bottom: Math.max(0, -2 * y), left: Math.max(0, 2 * x), right: Math.max(0, -2 * x) }
}

// How far from the middle of the map the globe's rim is, in points: a tangent from the camera, the farthest it sees.
export function globeRimRadius(zoom: number, height: number): number {
  'worklet'
  const radius = globeRadius(zoom)
  const distance = globeCameraDistance(height)
  return (distance * radius) / Math.sqrt(2 * radius * distance + distance * distance)
}

// The zoom at which the globe's rim is `rim` points from the middle of the map (globeRimRadius turned round).
export function zoomForRim(rim: number, height: number): number {
  'worklet'
  const distance = globeCameraDistance(height)
  return zoomForRadius((rim * rim + rim * Math.sqrt(rim * rim + distance * distance)) / distance)
}

// (lon, lat) as a point of the unit globe the way the camera over `center` sees it: x east, y north, z toward the camera.
function toView(center: LonLat, lon: number, lat: number): [number, number, number] {
  'worklet'
  const phi = lat * RADIANS
  const centerPhi = center[1] * RADIANS
  const lambda = (lon - center[0]) * RADIANS
  const cosPhi = Math.cos(phi)
  const sinPhi = Math.sin(phi)
  const facing = cosPhi * Math.cos(lambda)
  return [cosPhi * Math.sin(lambda), sinPhi * Math.cos(centerPhi) - facing * Math.sin(centerPhi), sinPhi * Math.sin(centerPhi) + facing * Math.cos(centerPhi)]
}

// toView turned round: the place at a point of the unit globe seen from the camera over `center`.
function fromView(center: LonLat, x: number, y: number, z: number): LonLat {
  'worklet'
  const centerPhi = center[1] * RADIANS
  const sinPhi = Math.max(-1, Math.min(1, y * Math.cos(centerPhi) + z * Math.sin(centerPhi)))
  const facing = -y * Math.sin(centerPhi) + z * Math.cos(centerPhi)
  return [center[0] + Math.atan2(x, facing) / RADIANS, Math.asin(sinPhi) / RADIANS]
}

// How far round the globe the camera sees, as z on the unit globe: the plane its tangents touch the globe along.
function horizonOf(radius: number, distance: number): number {
  'worklet'
  return radius / (radius + distance)
}

// The point of the unit globe (as toView gives it) seen `right` and `up` points from the middle of the map: where a
// ray from the camera meets the globe, or the nearest point of its rim for a ray that misses it.
function viewAt(radius: number, distance: number, right: number, up: number): [number, number, number] {
  'worklet'
  const camera = (radius + distance) / radius
  const a = right * right + up * up + distance * distance
  const b = -2 * camera * distance
  const c = camera * camera - 1
  const discriminant = b * b - 4 * a * c
  if (discriminant >= 0) {
    const t = (-b - Math.sqrt(discriminant)) / (2 * a)
    return [t * right, t * up, camera - t * distance]
  }
  const across = Math.hypot(right, up)
  const z = 1 / camera
  const reach = Math.sqrt(1 - z * z)
  return [(reach * right) / across, (reach * up) / across, z]
}

// Where on the screen the camera's middle is: the screen's middle moved by the camera's offset.
function middleX(frame: MapFrame): number {
  'worklet'
  return frame.width / 2 + (frame.offset?.x ?? 0)
}

function middleY(frame: MapFrame): number {
  'worklet'
  return frame.height / 2 + (frame.offset?.y ?? 0)
}

// The screen position of (lon, lat) on the globe. A place round the back is put on the rim, in its direction from the
// middle, so an outline that runs over the horizon follows the rim and a touch still finds what shows of it.
export function globeToScreen(frame: MapFrame, lon: number, lat: number): { x: number; y: number } {
  'worklet'
  const radius = globeRadius(frame.zoom)
  const distance = globeCameraDistance(frame.height)
  const view = toView(frame.center, lon, lat)
  let x = view[0]
  let y = view[1]
  let z = view[2]
  const horizon = horizonOf(radius, distance)
  if (z < horizon) {
    const across = Math.hypot(x, y)
    const reach = Math.sqrt(1 - horizon * horizon)
    x = across > 1e-12 ? (x / across) * reach : reach
    y = across > 1e-12 ? (y / across) * reach : 0
    z = horizon
  }
  const depth = distance + radius * (1 - z)
  return { x: middleX(frame) + (distance * radius * x) / depth, y: middleY(frame) - (distance * radius * y) / depth }
}

// Whether (lon, lat) is on the side of the globe the camera sees.
export function onNearSide(frame: MapFrame, lon: number, lat: number): boolean {
  'worklet'
  return toView(frame.center, lon, lat)[2] >= horizonOf(globeRadius(frame.zoom), globeCameraDistance(frame.height))
}

// The place under (x, y) on the screen, or the nearest point of the globe's rim for a point off the globe. Its longitude
// is within 180 degrees of the camera's.
export function globeFromScreen(frame: MapFrame, x: number, y: number): LonLat {
  'worklet'
  const view = viewAt(globeRadius(frame.zoom), globeCameraDistance(frame.height), x - middleX(frame), middleY(frame) - y)
  return fromView(frame.center, view[0], view[1], view[2])
}

// The camera at `zoom` that puts `focal` at (x, y) on the screen, north up: how a pinch zooms about the fingers, a
// double tap about the tap and the wheel about the cursor. A place no north-up camera can put there (a pole off the
// middle line) comes as near as it can, and the camera's middle stays inside Web Mercator's edge. `offset` is the
// camera's (MapCamera), kept.
export function globeCameraAt(focal: LonLat, x: number, y: number, zoom: number, width: number, height: number, offset?: ScreenOffset): MapCamera {
  'worklet'
  const view = viewAt(globeRadius(zoom), globeCameraDistance(height), x - width / 2 - (offset?.x ?? 0), height / 2 + (offset?.y ?? 0) - y)
  // The camera's latitude turns the focal's (sin lat) onto the view's y and z: y cos(c) + z sin(c) = sin(lat).
  const across = Math.max(1e-12, Math.hypot(view[1], view[2]))
  const sinLat = Math.sin(focal[1] * RADIANS)
  const turn = Math.asin(Math.max(-1, Math.min(1, sinLat / across)))
  const lat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, (turn - Math.atan2(view[1], view[2])) / RADIANS))
  const centerPhi = lat * RADIANS
  const facing = -view[1] * Math.sin(centerPhi) + view[2] * Math.cos(centerPhi)
  const camera: MapCamera = { center: [wrapLon(focal[0] - Math.atan2(view[0], facing) / RADIANS), lat], zoom, projection: 'globe' }
  if (offset) camera.offset = offset
  return camera
}

// The camera a drag of (dx, dy) points has turned `start` to, as MapLibre's globe pans: the middle of the map follows
// the finger, a degree a degree's worth of points (PAN_* above for east and west), the globe's size kept.
export function globePanCamera(start: MapCamera, dx: number, dy: number): MapCamera {
  'worklet'
  const degreesPerPoint = 360 / (TILE_SIZE * Math.pow(2, start.zoom))
  const lat = start.center[1]
  const zoomedOut = Math.max(0, Math.min(1, (PAN_EASE_FROM_ZOOM - start.zoom) / (PAN_EASE_FROM_ZOOM - PAN_EASE_TO_ZOOM)))
  const full = 1 / Math.max(0.05, Math.cos(Math.min(Math.abs(lat), MAX_MERCATOR_LAT) * RADIANS))
  const eased = 1 / Math.cos(Math.min(Math.abs(lat), PAN_LAT_LIMIT) * RADIANS)
  const lonSpeed = full + (eased - full) * zoomedOut
  const camera: MapCamera = {
    center: [wrapLon(start.center[0] - dx * degreesPerPoint * lonSpeed), Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat + dy * degreesPerPoint))],
    zoom: start.zoom,
    projection: 'globe'
  }
  if (start.offset) camera.offset = start.offset
  return camera
}

// The camera `t` of the way (0 to 1) from `from` to `to`: east or west the short way round, north or south, the
// globe's size and its place on the screen evenly.
export function globeLerpCamera(from: MapCamera, to: MapCamera, t: number): MapCamera {
  'worklet'
  let lonStep = to.center[0] - from.center[0]
  if (lonStep > 180) lonStep -= 360
  else if (lonStep < -180) lonStep += 360
  const camera: MapCamera = { center: [wrapLon(from.center[0] + lonStep * t), from.center[1] + (to.center[1] - from.center[1]) * t], zoom: from.zoom + (to.zoom - from.zoom) * t, projection: 'globe' }
  if (from.offset || to.offset) {
    const fromX = from.offset?.x ?? 0
    const fromY = from.offset?.y ?? 0
    camera.offset = { x: fromX + ((to.offset?.x ?? 0) - fromX) * t, y: fromY + ((to.offset?.y ?? 0) - fromY) * t }
  }
  return camera
}

// The furthest out the globe goes: a third of the map's height across. MapLibre would go further; past this the globe
// is too small to play on.
export function globeMinZoom(height: number): number {
  'worklet'
  return zoomForRim(height / 6, height)
}

// Points sampled over a box of the map (MercatorBounds), for fitting and for asking whether it's in view: a 9 by 9 grid
// of its latitudes and longitudes, which on the globe bulge where its straight edges don't.
const BOX_STEPS = 8

function boxPoints(bounds: MercatorBounds): LonLat[] {
  const west = lonFromMercatorX(bounds.minX)
  const east = lonFromMercatorX(bounds.maxX)
  const north = latFromMercatorY(bounds.minY)
  const south = latFromMercatorY(bounds.maxY)
  const points: LonLat[] = []
  for (let i = 0; i <= BOX_STEPS; i++) {
    for (let j = 0; j <= BOX_STEPS; j++) points.push([west + ((east - west) * i) / BOX_STEPS, south + ((north - south) * j) / BOX_STEPS])
  }
  return points
}

// The middle of a box, in degrees: on the globe the middle of its latitudes, not of its Mercator height.
function boxMiddle(bounds: MercatorBounds): LonLat {
  return [(lonFromMercatorX(bounds.minX) + lonFromMercatorX(bounds.maxX)) / 2, (latFromMercatorY(bounds.minY) + latFromMercatorY(bounds.maxY)) / 2]
}

// Whether every point is on the near side and inside `rect` (left, top, right, bottom) on the screen through `frame`.
function allInside(points: readonly LonLat[], frame: MapFrame, left: number, top: number, right: number, bottom: number): boolean {
  for (const [lon, lat] of points) {
    if (!onNearSide(frame, lon, lat)) return false
    const at = globeToScreen(frame, lon, lat)
    if (at.x < left || at.x > right || at.y < top || at.y > bottom) return false
  }
  return true
}

// The camera that centers `bounds` in the part of the map inside `padding`, as large as it goes with all of it on the
// near side and within `fill` of that part's width and height. The globe is drawn round that part's middle (the
// camera's offset), so a box the globe can't show at once (the whole world) gets the whole globe there, its rim at
// `fill` of the part's smaller side.
export function globeFitCamera(bounds: MercatorBounds, width: number, height: number, fill: number, padding: MapPadding = NO_PADDING): MapCamera {
  const innerWidth = Math.max(1, width - padding.left - padding.right)
  const innerHeight = Math.max(1, height - padding.top - padding.bottom)
  const x = padding.left + innerWidth / 2
  const y = padding.top + innerHeight / 2
  const halfWidth = (innerWidth * fill) / 2
  const halfHeight = (innerHeight * fill) / 2
  const middle = boxMiddle(bounds)
  const points = boxPoints(bounds)
  // The globe drawn round the middle of that part, so the whole globe fits in it too.
  const offset = x === width / 2 && y === height / 2 ? undefined : { x: x - width / 2, y: y - height / 2 }
  const cameraAt = (zoom: number) => globeCameraAt(middle, x, y, zoom, width, height, offset)
  const fits = (zoom: number) => allInside(points, { ...cameraAt(zoom), width, height }, x - halfWidth, y - halfHeight, x + halfWidth, y + halfHeight)
  const whole = zoomForRim(Math.min(halfWidth, halfHeight), height)
  if (!fits(whole)) return cameraAt(whole)
  if (fits(MAX_ZOOM)) return cameraAt(MAX_ZOOM)
  let low = whole
  let high = MAX_ZOOM
  for (let i = 0; i < 40; i++) {
    const zoom = (low + high) / 2
    if (fits(zoom)) low = zoom
    else high = zoom
  }
  return cameraAt(low)
}

// The whole globe, turned to Europe and Africa, its rim at 90% of the map's smaller side.
export function globeWorldCamera(width: number, height: number): MapCamera {
  return { center: [10, 20], zoom: zoomForRim((Math.min(width, height) / 2) * 0.9, height), projection: 'globe' }
}

// Whether all of `bounds` is on the near side and inside the part of the map within `padding`.
export function globeBoundsInView(bounds: MercatorBounds, frame: MapFrame, padding: MapPadding = NO_PADDING): boolean {
  return allInside(boxPoints(bounds), frame, padding.left, padding.top, frame.width - padding.right, frame.height - padding.bottom)
}
