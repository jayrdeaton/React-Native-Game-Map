import type { LonLat } from './types'

// Web Mercator as MapLibre draws it: at zoom z the whole world is TILE_SIZE · 2^z points wide, on
// iOS, Android and the web alike. The app sets the map's camera itself and never lets the map move on
// its own, so these give the exact screen position of any point, which is how a drag on the screen
// becomes a new place on the globe and a drag or a pinch moves the camera (camera.ts). The globe's are
// in globe.ts, and projection.ts picks between them by the camera's projection.

export const TILE_SIZE = 512

// How far north or south Web Mercator goes; the map shows nothing beyond.
export const MAX_MERCATOR_LAT = 85.0511

const RADIANS = Math.PI / 180

// How the map draws the world: flat in Web Mercator, or on a globe (maplibre-gl's vertical perspective, on the web
// only until MapLibre Native has one; globe.ts).
export type MapProjection = 'mercator' | 'globe'

// Where the map looks. `projection` is Web Mercator unless it's 'globe', where `zoom` is the globe's size rather than
// MapLibre's own zoom (globe.ts, mapLibreZoom). `offset` is where on the screen a globe camera's middle sits, in points
// from the screen's middle (MapLibre's padding, which moves the whole picture): the globe is drawn round it, so one
// framed in part of the screen (above a panel) sits in that part. A flat camera has none: it frames part of the screen
// by moving its middle instead.
export type MapCamera = { center: LonLat; zoom: number; projection?: MapProjection; offset?: ScreenOffset }

// Points right and down from the screen's middle.
export type ScreenOffset = { x: number; y: number }

// A camera and the size of the map it looks through.
export type MapFrame = MapCamera & { width: number; height: number }

// 0 to 1 across the world, west to east.
export function mercatorX(lon: number): number {
  'worklet'
  return (lon + 180) / 360
}

// 0 to 1 down the world, north to south.
export function mercatorY(lat: number): number {
  'worklet'
  const phi = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat)) * RADIANS
  return 0.5 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / (2 * Math.PI)
}

export function lonFromMercatorX(x: number): number {
  'worklet'
  return x * 360 - 180
}

export function latFromMercatorY(y: number): number {
  'worklet'
  return (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2) / RADIANS
}

export function mercatorToScreen(frame: MapFrame, lon: number, lat: number): { x: number; y: number } {
  'worklet'
  const worldSize = TILE_SIZE * Math.pow(2, frame.zoom)
  return {
    x: (mercatorX(lon) - mercatorX(frame.center[0])) * worldSize + frame.width / 2,
    y: (mercatorY(lat) - mercatorY(frame.center[1])) * worldSize + frame.height / 2
  }
}

export function mercatorFromScreen(frame: MapFrame, x: number, y: number): LonLat {
  'worklet'
  const worldSize = TILE_SIZE * Math.pow(2, frame.zoom)
  return [lonFromMercatorX(mercatorX(frame.center[0]) + (x - frame.width / 2) / worldSize), latFromMercatorY(mercatorY(frame.center[1]) + (y - frame.height / 2) / worldSize)]
}

export type MercatorBounds = { minX: number; maxX: number; minY: number; maxY: number }

export function mercatorBounds(shapes: number[][][][][]): MercatorBounds {
  // The box in degrees first, then its corners projected: x grows with longitude and y falls with latitude, so its edges
  // are the same as with every point projected, without a logarithm and a tangent for each (AtlasTastic's World, 165,000
  // points, took half a second on a budget Android phone, 2026-12-21).
  let west = Infinity
  let east = -Infinity
  let south = Infinity
  let north = -Infinity
  for (const polygons of shapes) {
    for (const polygon of polygons) {
      const ring = polygon[0]
      for (let i = 0; i < ring.length; i++) {
        const point = ring[i]
        const lon = point[0]
        const lat = point[1]
        if (lon < west) west = lon
        if (lon > east) east = lon
        if (lat < south) south = lat
        if (lat > north) north = lat
      }
    }
  }
  if (west > east) return { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
  return { minX: mercatorX(west), maxX: mercatorX(east), minY: mercatorY(north), maxY: mercatorY(south) }
}

export function boundsCenter(bounds: MercatorBounds): LonLat {
  return [lonFromMercatorX((bounds.minX + bounds.maxX) / 2), latFromMercatorY((bounds.minY + bounds.maxY) / 2)]
}

export const MIN_ZOOM = 0
export const MAX_ZOOM = 16

// The furthest out the map goes at `height` points tall: MapLibre (native and on the web) won't zoom out
// past the world's height filling the map's, and zooms in to it on its own, so a camera further out
// drew the map somewhere other than where the app thought it was. On a phone that's above MIN_ZOOM: a
// continent framed with another wanted further out, and the moved place's name sat 27 points off its
// spot on the map (2026-12-03).
export function mercatorMinZoom(height: number): number {
  'worklet'
  return Math.max(MIN_ZOOM, Math.log2(height / TILE_SIZE))
}

// Room kept clear at the map's edges when framing: what sits over the map there (the status bar, the
// settings button, the sentence bar at the bottom).
export type MapPadding = { top: number; right: number; bottom: number; left: number }

export const NO_PADDING: MapPadding = { top: 0, right: 0, bottom: 0, left: 0 }

// The camera that centers `bounds` in the part of the map inside `padding` and makes them fill `fill` of
// that part's width or height, whichever runs out first.
// Keeps the camera from looking past the top or bottom of the world, as far as the map's height allows.
// MapLibre holds its own camera there too, so a camera past it would draw the map somewhere other than
// where the app thinks it is.
export function clampCenterY(y: number, zoom: number, height: number): number {
  'worklet'
  const halfView = height / 2 / (TILE_SIZE * Math.pow(2, zoom))
  return halfView >= 0.5 ? 0.5 : Math.min(1 - halfView, Math.max(halfView, y))
}

export function mercatorFitCamera(bounds: MercatorBounds, width: number, height: number, fill: number, padding: MapPadding = NO_PADDING): MapCamera {
  const spanX = Math.max(bounds.maxX - bounds.minX, 1e-9)
  const spanY = Math.max(bounds.maxY - bounds.minY, 1e-9)
  const innerWidth = Math.max(1, width - padding.left - padding.right)
  const innerHeight = Math.max(1, height - padding.top - padding.bottom)
  const scale = Math.min((innerWidth * fill) / spanX, (innerHeight * fill) / spanY)
  const zoom = Math.max(mercatorMinZoom(height), Math.min(MAX_ZOOM, Math.log2(scale / TILE_SIZE)))
  // The camera looks at the middle of the whole map, so it's moved by however far the middle of the
  // padded part is from it.
  const worldSize = TILE_SIZE * Math.pow(2, zoom)
  const x = (bounds.minX + bounds.maxX) / 2 + (padding.right - padding.left) / 2 / worldSize
  // Held inside the world (clampCenterY) as MapLibre holds it. A pair reaching up to the top of the map
  // (a continent turned far north) framed past it: MapLibre moved the map down to the world's edge, and
  // what the app draws over the map by this camera (the moved place's name, its anchor, the scale) sat
  // that much too low (2026-12-03).
  const y = clampCenterY((bounds.minY + bounds.maxY) / 2 + (padding.bottom - padding.top) / 2 / worldSize, zoom, height)
  return { center: [lonFromMercatorX(x), latFromMercatorY(y)], zoom }
}

// The whole world across, for the map before anything is compared, as far as the map's height lets it
// zoom out (minZoomFor) and held inside the world (clampCenterY).
export function mercatorWorldCamera(width: number, height: number): MapCamera {
  const zoom = Math.max(mercatorMinZoom(height), Math.log2(width / TILE_SIZE))
  return { center: [10, latFromMercatorY(clampCenterY(mercatorY(25), zoom, height))], zoom }
}

// The camera `t` of the way (0 to 1) from `from` to `to`, moving straight across the map (in Web
// Mercator, the short way round the world) and zooming evenly: how the app animates the camera itself,
// a frame at a time, so the moved place can stay put on the screen while the map moves under it.
export function mercatorLerpCamera(from: MapCamera, to: MapCamera, t: number): MapCamera {
  'worklet'
  let lonStep = to.center[0] - from.center[0]
  if (lonStep > 180) lonStep -= 360
  else if (lonStep < -180) lonStep += 360
  const fromY = mercatorY(from.center[1])
  const y = fromY + (mercatorY(to.center[1]) - fromY) * t
  return { center: [from.center[0] + lonStep * t, latFromMercatorY(y)], zoom: from.zoom + (to.zoom - from.zoom) * t }
}

// How long the map's own flight to a new pair takes (MapLibre's flyTo, useMapFlight): longer the
// farther it goes, in screens at the lower of the two zooms, and the more it zooms, from
// FLIGHT_MIN_MS to FLIGHT_MAX_MS.
export const FLIGHT_MIN_MS = 600
export const FLIGHT_MAX_MS = 1800

export function flightMs(from: MapCamera, to: MapCamera, width: number): number {
  const worldSize = TILE_SIZE * Math.pow(2, Math.min(from.zoom, to.zoom))
  let across = Math.abs(mercatorX(to.center[0]) - mercatorX(from.center[0]))
  if (across > 0.5) across = 1 - across
  const down = mercatorY(to.center[1]) - mercatorY(from.center[1])
  const screens = (Math.hypot(across, down) * worldSize) / Math.max(1, width)
  const ms = FLIGHT_MIN_MS + 300 * Math.log2(1 + screens) + 100 * Math.abs(to.zoom - from.zoom)
  return Math.round(Math.min(FLIGHT_MAX_MS, ms))
}

// Whether all of `bounds` is inside the part of the map within `padding`, in the copy of the world nearest the camera.
export function mercatorBoundsInView(bounds: MercatorBounds, frame: MapFrame, padding: MapPadding = NO_PADDING): boolean {
  const worldSize = TILE_SIZE * Math.pow(2, frame.zoom)
  const middleX = (bounds.minX + bounds.maxX) / 2
  const centerX = mercatorX(frame.center[0])
  const shift = Math.round(centerX - middleX)
  const left = centerX - (frame.width / 2 - padding.left) / worldSize
  const right = centerX + (frame.width / 2 - padding.right) / worldSize
  const top = mercatorY(frame.center[1]) - (frame.height / 2 - padding.top) / worldSize
  const bottom = mercatorY(frame.center[1]) + (frame.height / 2 - padding.bottom) / worldSize
  return bounds.minX + shift >= left && bounds.maxX + shift <= right && bounds.minY >= top && bounds.maxY <= bottom
}
