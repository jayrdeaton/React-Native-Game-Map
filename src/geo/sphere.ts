import polylabel from 'polylabel'

import { MAX_MERCATOR_LAT } from './mercator'
import type { GeoPolygon, LonLat } from './types'

// Moving a shape across the globe without changing its size or shape: every point is turned on the
// sphere (a rigid rotation), never shifted in latitude and longitude, so the shape keeps its true area
// and outline wherever it goes. The map then draws it in Web Mercator like everything else, which is
// what makes a shape dragged toward a pole grow on screen, just as the land around it does.
//
// The functions marked 'worklet' also run on the UI thread, where a drag recomputes the overlay every
// frame, and the map draws it from there (MapSurface's animatedData).

export type Vec3 = [number, number, number]

// A shape ready to be moved: each polygon's rings as flat [x, y, z, x, y, z, ...] lists of points on
// the unit sphere, the point it's moved by, and how far its furthest point is from there. The lists are typed arrays,
// which Worklets copies to the UI thread whole: as plain arrays it copied them a number at a time, half a second for
// Canada's 18,000 points on a budget Android phone (2026-12-21).
export type PreparedShape = {
  polygons: Float64Array[][]
  center: LonLat
  radiusDegrees: number
  // Where the shape's name goes (a unit vector, like the outline's points): the point inside its
  // largest part farthest from its edges (labelPoint), so it turns and moves with the shape.
  labelAt: Vec3
}

const RADIANS = Math.PI / 180

export function toVector(lon: number, lat: number): Vec3 {
  'worklet'
  const lambda = lon * RADIANS
  const phi = lat * RADIANS
  const cosPhi = Math.cos(phi)
  return [cosPhi * Math.cos(lambda), cosPhi * Math.sin(lambda), Math.sin(phi)]
}

export function toLonLat(v: Vec3): LonLat {
  'worklet'
  return [Math.atan2(v[1], v[0]) / RADIANS, Math.asin(Math.max(-1, Math.min(1, v[2]))) / RADIANS]
}

// Row-major 3x3 matrix for a turn of `angle` radians about the unit axis `k`, counterclockwise seen from
// the axis' tip (Rodrigues' formula).
function axisRotation(k: Vec3, angle: number): number[] {
  'worklet'
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const t = 1 - c
  const [x, y, z] = k
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]
}

function multiply(a: number[], b: number[]): number[] {
  'worklet'
  const out = new Array<number>(9)
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      out[row * 3 + col] = a[row * 3] * b[col] + a[row * 3 + 1] * b[3 + col] + a[row * 3 + 2] * b[6 + col]
    }
  }
  return out
}

// The rotation that carries `from` to `to` with north kept up, then turns the shape `rotation` radians
// clockwise (as seen on a north-up map) about its new center. Moving east or west is a turn about the
// Earth's axis, and moving north or south a turn along the new meridian, so a shape that isn't turned
// arrives upright instead of tilted the way the shortest path across the globe would leave it.
export function placementMatrix(from: LonLat, to: LonLat, rotation: number): number[] {
  'worklet'
  const alongLatitude = axisRotation([0, 0, 1], (to[0] - from[0]) * RADIANS)
  const toLambda = to[0] * RADIANS
  // A turn about the east-pointing axis lowers latitude, hence the minus.
  const alongMeridian = axisRotation([-Math.sin(toLambda), Math.cos(toLambda), 0], -(to[1] - from[1]) * RADIANS)
  const turn = axisRotation(toVector(to[0], to[1]), -rotation)
  return multiply(turn, multiply(alongMeridian, alongLatitude))
}

function polygonsOf(geometry: GeoPolygon): number[][][][] {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
}

// The middle of a shape on the sphere: the center of the box around its outline in 3D, pushed back
// out to the surface. Unlike a longitude/latitude box it isn't thrown by the antimeridian (Russia,
// Fiji) or a pole (Antarctica).
export function sphereCenter(geometry: GeoPolygon): LonLat {
  return middleOf(polygonsOf(geometry).map((polygon) => [polygon[0].flatMap(([lon, lat]) => toVector(lon, lat))]))
}

// sphereCenter, of rings already on the unit sphere (each polygon's outer one is its first).
function middleOf(polygons: ArrayLike<number>[][]): LonLat {
  const min: Vec3 = [Infinity, Infinity, Infinity]
  const max: Vec3 = [-Infinity, -Infinity, -Infinity]
  for (const [outer] of polygons) {
    for (let i = 0; i < outer.length; i++) {
      const axis = i % 3
      if (outer[i] < min[axis]) min[axis] = outer[i]
      if (outer[i] > max[axis]) max[axis] = outer[i]
    }
  }
  const mid: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]
  const length = Math.hypot(...mid)
  // toLonLat reads the latitude straight off z, which is only right on the surface. The box's middle
  // lies inside the globe, deep inside for a big shape: Antarctica's came out at 69°S rather than near
  // the pole, so it started 20° off its home, toward the Peninsula (Jay, 2026-12-03).
  return length < 1e-9 ? [0, 0] : toLonLat([mid[0] / length, mid[1] / length, mid[2] / length])
}

export function prepareShape(geometry: GeoPolygon): PreparedShape {
  const polygons = polygonsOf(geometry).map((polygon) =>
    polygon.map((ring) => {
      const flat = new Float64Array(ring.length * 3)
      for (let i = 0; i < ring.length; i++) {
        const v = toVector(ring[i][0], ring[i][1])
        flat[i * 3] = v[0]
        flat[i * 3 + 1] = v[1]
        flat[i * 3 + 2] = v[2]
      }
      return flat
    })
  )
  const center = middleOf(polygons)
  const [cx, cy, cz] = toVector(center[0], center[1])
  // The farthest point is the one with the least dot product with the middle, so one arc cosine does for them all.
  let least = 1
  for (const polygon of polygons) {
    for (const flat of polygon) {
      for (let i = 0; i < flat.length; i += 3) {
        const dot = flat[i] * cx + flat[i + 1] * cy + flat[i + 2] * cz
        if (dot < least) least = dot
      }
    }
  }
  return { polygons, center, radiusDegrees: Math.acos(Math.max(-1, least)) / RADIANS, labelAt: toVector(...labelPoint(geometry)) }
}

// A shape's largest part (by its outer ring's area), and the point inside it farthest from its edges
// (polylabel, the pole of inaccessibility, as MapLibre places a polygon's name): the middle of the box
// around a shape can fall in a narrow waist or outside it altogether (Thailand's, near Bangkok, rather
// than its main body). Worked out on longitudes squeezed by the cosine of the latitude, so a shape far
// north or south isn't judged stretched east to west. Longitudes must already be unwrapped.
export function labelPoint(geometry: GeoPolygon): LonLat {
  const polygons = polygonsOf(geometry)
  let largest = polygons[0]
  let largestArea = -1
  for (const polygon of polygons) {
    const area = Math.abs(ringArea(polygon[0]))
    if (area > largestArea) {
      largest = polygon
      largestArea = area
    }
  }
  let latSum = 0
  for (const [, lat] of largest[0]) latSum += lat
  const squeeze = Math.max(0.01, Math.cos((latSum / largest[0].length) * RADIANS))
  const [x, y] = polylabel(
    largest.map((ring) => ring.map(([lon, lat]) => [lon * squeeze, lat])),
    0.01
  )
  return [x / squeeze, y]
}

// Twice a ring's signed area, in degrees (the shoelace formula): enough to compare parts by size.
function ringArea(ring: number[][]): number {
  let area = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) area += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1])
  return area
}

// Keeps longitudes within 180° of `aroundLon` instead of wrapping at ±180, so a shape that crosses the
// antimeridian is one piece. The map draws longitudes past ±180 in the next copy of the world.
export function unwrapLon(lon: number, aroundLon: number): number {
  'worklet'
  return lon + 360 * Math.round((aroundLon - lon) / 360)
}

// A longitude brought back to -180 up to 180, for one that has gone round the world (a map panned a
// long way east or west).
export function wrapLon(lon: number): number {
  'worklet'
  return ((((lon + 180) % 360) + 360) % 360) - 180
}

// The point (x, y, z) moved toward or away from `c` along the great circle through both, its angle
// from `c` times `scale`: a shape scaled about its own middle on the globe, every direction alike, as
// AtlasTastic's hard levels hand pieces over at the wrong size (2026-12-06). Defined above the worklets
// that call it: a worklet captures what it calls where it's defined.
export function scaleAbout(c: Vec3, x: number, y: number, z: number, scale: number): Vec3 {
  'worklet'
  const cos = Math.max(-1, Math.min(1, x * c[0] + y * c[1] + z * c[2]))
  const angle = Math.acos(cos)
  const sin = Math.sin(angle)
  if (sin < 1e-12) return [x, y, z]
  const tx = (x - c[0] * cos) / sin
  const ty = (y - c[1] * cos) / sin
  const tz = (z - c[2] * cos) / sin
  const a = Math.min(Math.PI, angle * scale)
  const ca = Math.cos(a)
  const sa = Math.sin(a)
  return [c[0] * ca + tx * sa, c[1] * ca + ty * sa, c[2] * ca + tz * sa]
}

// The shape moved so its center sits at `to` and turned `rotation` radians clockwise, as MultiPolygon
// coordinates with longitudes unwrapped around `to`, and scaled about its middle by `scale` (1 unless
// given: hard levels, scaleAbout).
//
// It runs for every point of a shape on every frame of a drag, so it makes nothing a point but the point itself: with a
// vector made and two functions called for each, a budget Android phone took 6 µs a point rather than 3 (2026-12-21).
export function placeShape(shape: PreparedShape, to: LonLat, rotation: number, scale?: number): number[][][][] {
  'worklet'
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = placementMatrix(shape.center, to, rotation)
  const s = scale ?? 1
  const c = s === 1 ? null : toVector(shape.center[0], shape.center[1])
  const aroundLon = to[0]
  const polygons: number[][][][] = []
  for (let p = 0; p < shape.polygons.length; p++) {
    const rings: number[][][] = []
    for (let r = 0; r < shape.polygons[p].length; r++) {
      const flat = shape.polygons[p][r]
      const ring: number[][] = []
      for (let i = 0; i < flat.length; i += 3) {
        let a = flat[i]
        let b = flat[i + 1]
        let d = flat[i + 2]
        if (c) {
          const v = scaleAbout(c, a, b, d, s)
          a = v[0]
          b = v[1]
          d = v[2]
        }
        const z = m6 * a + m7 * b + m8 * d
        const lon = Math.atan2(m3 * a + m4 * b + m5 * d, m0 * a + m1 * b + m2 * d) / RADIANS
        const lat = Math.asin(z > 1 ? 1 : z < -1 ? -1 : z) / RADIANS
        // unwrapLon around `to`, rounded to about a meter, which keeps the text the map is handed every frame short.
        ring.push([Math.round((lon + 360 * Math.round((aroundLon - lon) / 360)) * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5])
      }
      rings.push(ring)
    }
    polygons.push(rings)
  }
  return polygons
}

// Where the shape's name goes when it's placed at `to`, turned `rotation` and scaled by `scale` (as
// placeShape places its outline), its longitude kept within 180° of `to`'s.
export function placeLabel(shape: PreparedShape, to: LonLat, rotation: number, scale?: number): LonLat {
  'worklet'
  const m = placementMatrix(shape.center, to, rotation)
  const s = scale ?? 1
  const [x0, y0, z0] = s === 1 ? shape.labelAt : scaleAbout(toVector(shape.center[0], shape.center[1]), shape.labelAt[0], shape.labelAt[1], shape.labelAt[2], s)
  const [lon, lat] = toLonLat([m[0] * x0 + m[1] * y0 + m[2] * z0, m[3] * x0 + m[4] * y0 + m[5] * z0, m[6] * x0 + m[7] * y0 + m[8] * z0])
  return [unwrapLon(lon, to[0]), lat]
}

// How much a ring's longitude turns as it goes round: about ±360 for a ring around a pole
// (Antarctica's), about 0 for any other.
function ringWinding(ring: number[][]): number {
  let winding = 0
  for (let i = 1; i < ring.length; i++) {
    let step = ring[i][0] - ring[i - 1][0]
    if (step > 180) step -= 360
    else if (step < -180) step += 360
    winding += step
  }
  return winding
}

// Whether a ring runs the whole way round the world: it winds round a pole (110m Antarctica), or it
// spans every longitude and closes along the bottom (50m and 10m Antarctica, whose mainland runs from
// -180 to 180 and back along -89.999° or -90°). Either way it's already drawn right, and no unwrapping can keep it in
// one piece within 180° of a middle.
function goesRoundTheWorld(ring: number[][]): boolean {
  if (Math.abs(ringWinding(ring)) > 180) return true
  let minLon = Infinity
  let maxLon = -Infinity
  for (const [lon] of ring) {
    if (lon < minLon) minLon = lon
    if (lon > maxLon) maxLon = lon
  }
  return maxLon - minLon > 350
}

// A place's own outline with longitudes unwrapped around its middle, for drawing it where it is. A
// polygon that goes round the world is left as it is (goesRoundTheWorld).
export function unwrapGeometry(geometry: GeoPolygon): number[][][][] {
  const aroundLon = sphereCenter(geometry)[0]
  return polygonsOf(geometry).map((polygon) => (goesRoundTheWorld(polygon[0]) ? polygon : polygon.map((ring) => ring.map(([lon, lat]) => [unwrapLon(lon, aroundLon), lat]))))
}

// The furthest north or south any part of the overlay may go: a degree inside Web Mercator's edge.
export const OVERLAY_LAT_LIMIT = MAX_MERCATOR_LAT - 1

// Whether the shape, centered at latitude `lat` and turned `rotation`, can be drawn on the map: no
// point past OVERLAY_LAT_LIMIT, and no ring around a pole, which a flat map can't draw as one shape (a
// big shape turned near a pole can wrap round it with every point still below the limit). Longitude
// doesn't matter to either.
export function fitsOnMap(shape: PreparedShape, lat: number, rotation: number, scale?: number): boolean {
  'worklet'
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = placementMatrix(shape.center, [shape.center[0], lat], rotation)
  const s = scale ?? 1
  const c = s === 1 ? null : toVector(shape.center[0], shape.center[1])
  const zLimit = Math.sin(OVERLAY_LAT_LIMIT * RADIANS)
  for (let p = 0; p < shape.polygons.length; p++) {
    const outer = shape.polygons[p][0]
    let winding = 0
    let previousLon = 0
    for (let i = 0; i < outer.length; i += 3) {
      let a = outer[i]
      let b = outer[i + 1]
      let d = outer[i + 2]
      if (c) {
        const v = scaleAbout(c, a, b, d, s)
        a = v[0]
        b = v[1]
        d = v[2]
      }
      const z = m6 * a + m7 * b + m8 * d
      if (z > zLimit || z < -zLimit) return false
      const lon = Math.atan2(m3 * a + m4 * b + m5 * d, m0 * a + m1 * b + m2 * d) / RADIANS
      if (i > 0) {
        let step = lon - previousLon
        if (step > 180) step -= 360
        else if (step < -180) step += 360
        winding += step
      }
      previousLon = lon
    }
    if (Math.abs(winding) > 180) return false
  }
  return true
}

const CLAMP_STEPS = 14

// The latitude nearest `lat`, toward the equator, at which the shape fits on the map (fitsOnMap). A
// drag past the edge stops there, and so does a turn that would take part of the shape past it.
export function clampLatToMap(shape: PreparedShape, lat: number, rotation: number, scale?: number): number {
  'worklet'
  if (fitsOnMap(shape, lat, rotation, scale)) return lat
  // Too big to fit anywhere (no real place is): leave it on the equator.
  if (!fitsOnMap(shape, 0, rotation, scale)) return 0
  let fits = 0
  let overflows = lat
  for (let i = 0; i < CLAMP_STEPS; i++) {
    const middle = (fits + overflows) / 2
    if (fitsOnMap(shape, middle, rotation, scale)) fits = middle
    else overflows = middle
  }
  return fits
}
