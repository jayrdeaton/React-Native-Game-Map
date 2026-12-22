import { STAR_COLORS, starLayers } from '../geo/stars'

const dots = (d: string) =>
  d
    .split('M')
    .slice(1)
    .map((dot) => dot.split(/[a ]/).map(Number))

describe('starLayers', () => {
  it('fills a phone with about 230 stars, a handful of paths, none outside the box', () => {
    const layers = starLayers(402, 874)
    const all = layers.flatMap((layer) => dots(layer.d))
    expect(all.length).toBeGreaterThan(180)
    expect(all.length).toBeLessThan(300)
    expect(layers.length).toBeLessThanOrEqual(8)
    for (const [x, y] of all) {
      expect(x).toBeGreaterThanOrEqual(-2)
      expect(x).toBeLessThanOrEqual(402)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(874)
    }
    expect(new Set(layers.map((layer) => layer.color))).toEqual(new Set(Object.values(STAR_COLORS)))
  })

  it('is the same every time', () => {
    expect(starLayers(402, 874)).toEqual(starLayers(402, 874))
  })

  it("keeps a smaller window's stars as the window grows", () => {
    const small = new Set(starLayers(400, 768).flatMap((layer) => dots(layer.d).map((dot) => dot.join())))
    const large = new Set(starLayers(1024, 768).flatMap((layer) => dots(layer.d).map((dot) => dot.join())))
    // Every star of the smaller box's whole cells (to 384 across) is in the larger.
    const inWholeCells = [...small].filter((dot) => Number(dot.split(',')[0]) < 384)
    expect(inWholeCells.length).toBeGreaterThan(100)
    expect(inWholeCells.every((dot) => large.has(dot))).toBe(true)
  })

  // Over a picture of the globe (SpaceStill), where a star on the disc would be one in front of it.
  it('leaves out those on the globe, and only those, given its disc', () => {
    const hole = { x: 201, y: 437, r: 150 }
    const spots = (layers: ReturnType<typeof starLayers>) => layers.flatMap((layer) => dots(layer.d).map(([left, y, r]) => [left + r, y, r]))
    const all = spots(starLayers(402, 874))
    const around = spots(starLayers(402, 874, hole))
    // The path's numbers are rounded to hundredths.
    const clear = ([x, y, r]: number[]) => Math.hypot(x - hole.x, y - hole.y) - hole.r - r
    expect(around.every((star) => clear(star) > -0.02)).toBe(true)
    expect(around.length).toBeLessThan(all.length)
    expect(around.length).toBeGreaterThanOrEqual(all.filter((star) => clear(star) > 0.02).length)
  })
})
