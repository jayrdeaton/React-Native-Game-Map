// The stars in the space round a globe (SpaceStars, MapSpace's `stars`), as plain math: the same field every time, so they never jump
// between renders or launches. The field is dealt a square cell at a time, each cell from a seed of its own place, so a
// window that grows keeps the stars it had and only gains the new cells' (the web, a phone turned on its side).

// A cell's side, in points, and how many stars one holds: about 230 on a 402 by 874 phone.
const CELL = 128
const PER_CELL = 11
// The brightnesses a star takes, dimmest first, and how many of each (the dim ones most, as in a real sky).
const BRIGHTNESS = [0.28, 0.45, 0.65, 0.9] as const
const SHARE = [0.4, 0.3, 0.2, 0.1] as const
// A share of them faintly blue, the rest white.
const BLUE_SHARE = 0.18
export const STAR_COLORS = { white: '#ffffff', blue: '#c4d8ff' } as const
// Radius in points: mostly specks, a few larger.
const MIN_RADIUS = 0.35
const MAX_RADIUS = 1.25

// A star layer: one path of every star at one brightness and color, so the whole sky is a handful of elements.
export type StarLayer = { key: string; d: string; opacity: number; color: string }

// A small seeded generator (mulberry32): the same numbers for the same seed on every platform.
function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const brightnessOf = (u: number) => {
  let at = 0
  for (let i = 0; i < SHARE.length; i++) {
    at += SHARE[i]
    if (u < at) return i
  }
  return SHARE.length - 1
}

const dot = (x: number, y: number, r: number) => {
  const f = (n: number) => Math.round(n * 100) / 100
  return `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`
}

type Star = { x: number; y: number; r: number; level: number; color: keyof typeof STAR_COLORS }

// The stars over a box of this size, in its points, a cell at a time.
function starField(width: number, height: number): Star[] {
  const stars: Star[] = []
  for (let cy = 0; cy * CELL < height; cy++) {
    for (let cx = 0; cx * CELL < width; cx++) {
      const next = random((cx * 73856093) ^ (cy * 19349663) ^ 0x5eed)
      for (let i = 0; i < PER_CELL; i++) {
        const x = (cx + next()) * CELL
        const y = (cy + next()) * CELL
        const r = MIN_RADIUS + (MAX_RADIUS - MIN_RADIUS) * next() ** 3
        const level = brightnessOf(next())
        const color = next() < BLUE_SHARE ? 'blue' : 'white'
        if (x > width || y > height) continue
        stars.push({ x, y, r, level, color })
      }
    }
  }
  return stars
}

// The stars as a layer for each brightness and color that has any. With a `hole` (the globe's disc), those that would
// touch it are left out: for stars drawn over a picture of the map.
export function starLayers(width: number, height: number, hole?: { x: number; y: number; r: number }): StarLayer[] {
  const paths = new Map<string, string[]>()
  for (const { x, y, r, level, color } of starField(width, height)) {
    if (hole && Math.hypot(x - hole.x, y - hole.y) < hole.r + r) continue
    const key = `${color}-${level}`
    const list = paths.get(key) ?? []
    list.push(dot(x, y, r))
    paths.set(key, list)
  }
  return [...paths.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, dots]) => {
      const [color, level] = key.split('-')
      return { key, d: dots.join(''), opacity: BRIGHTNESS[Number(level)], color: STAR_COLORS[color as keyof typeof STAR_COLORS] }
    })
}

// The same stars as plain numbers, four to a star, for Android's native map, which paints them under itself (`spaceStars`,
// this package's patch to maplibre-react-native): x, y and radius in points, and its color with its brightness as the alpha
// (0xAARRGGBB).
export function starNumbers(width: number, height: number): number[] {
  return starField(width, height).flatMap(({ x, y, r, level, color }) => [x, y, r, Math.round(BRIGHTNESS[level] * 255) * 0x1000000 + parseInt(STAR_COLORS[color].slice(1), 16)])
}
