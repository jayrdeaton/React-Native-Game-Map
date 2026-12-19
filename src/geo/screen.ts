import type { MapFrame } from './mercator'
import { projectToScreen } from './projection'
import { unwrapLon } from './sphere'

// Outlines on the screen, for telling which shape a finger came down on.

// The outlines of `polygons` (lon/lat MultiPolygon coordinates) as screen points through `frame`,
// moved by a whole turn of longitude to the copy of the world nearest the camera. On the globe, what's round
// the back is put on its rim (globeToScreen). From HowBig's
// projectRings (src/geo/outlineSnap.ts), keeping each polygon's rings together.
export function projectPolygons(polygons: number[][][][], frame: MapFrame): number[][][][] {
  'worklet'
  const projected: number[][][][] = []
  const first = polygons[0]?.[0]?.[0]
  if (!first) return projected
  const shift = unwrapLon(first[0], frame.center[0]) - first[0]
  for (const polygon of polygons) {
    const rings: number[][][] = []
    for (const ring of polygon) {
      const points: number[][] = []
      for (let i = 0; i < ring.length; i++) {
        const p = projectToScreen(frame, ring[i][0] + shift, ring[i][1])
        points.push([p.x, p.y])
      }
      rings.push(points)
    }
    projected.push(rings)
  }
  return projected
}

// Whether (x, y) is inside `ring` (a closed ring of points), by the even-odd rule.
export function inRing(ring: number[][], x: number, y: number): boolean {
  'worklet'
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]
    const yi = ring[i][1]
    const xj = ring[j][0]
    const yj = ring[j][1]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

// Whether (x, y) is inside any of `polygons` (outer ring in, no hole of it in).
export function inPolygons(polygons: number[][][][], x: number, y: number): boolean {
  'worklet'
  for (const polygon of polygons) {
    if (polygon.length === 0 || !inRing(polygon[0], x, y)) continue
    let inHole = false
    for (let h = 1; h < polygon.length; h++) {
      if (inRing(polygon[h], x, y)) {
        inHole = true
        break
      }
    }
    if (!inHole) return true
  }
  return false
}

// How far (x, y) is from the nearest edge of `polygons`, in the same units, for a touch that lands
// just outside a small shape.
export function distanceToEdges(polygons: number[][][][], x: number, y: number): number {
  'worklet'
  let best = Infinity
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const ax = ring[j][0]
        const ay = ring[j][1]
        const dx = ring[i][0] - ax
        const dy = ring[i][1] - ay
        const lengthSquared = dx * dx + dy * dy
        const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSquared))
        const distance = Math.hypot(x - (ax + t * dx), y - (ay + t * dy))
        if (distance < best) best = distance
      }
    }
  }
  return best
}
