import { globeRimRadius } from '../geo/globe'
import { HALO_REACH, HALO_RING_STOPS, HALO_STOPS, haloBox } from '../geo/halo'
import type { MapCamera } from '../geo/mercator'

const WIDTH = 402
const HEIGHT = 874

describe('the halo round the globe', () => {
  it('sits round the globe, the rim and its reach either side', () => {
    const camera: MapCamera = { center: [-100, 45], zoom: 1.3, projection: 'globe' }
    const box = haloBox(camera, WIDTH, HEIGHT)
    expect(box).not.toBeNull()
    expect(box?.x).toBe(WIDTH / 2)
    expect(box?.y).toBe(HEIGHT / 2)
    expect(box?.size).toBeCloseTo(2 * globeRimRadius(1.3, HEIGHT) * (1 + HALO_REACH))
  })

  it("follows the camera's offset, where the globe is drawn", () => {
    const camera: MapCamera = { center: [-100, 45], zoom: 1.3, projection: 'globe', offset: { x: 0, y: -90 } }
    expect(haloBox(camera, WIDTH, HEIGHT)).toMatchObject({ x: WIDTH / 2, y: HEIGHT / 2 - 90 })
  })

  it('grows and shrinks with the globe', () => {
    const near = haloBox({ center: [0, 0], zoom: 2, projection: 'globe' }, WIDTH, HEIGHT)
    const far = haloBox({ center: [0, 0], zoom: 0.5, projection: 'globe' }, WIDTH, HEIGHT)
    expect(near?.size).toBeGreaterThan(far?.size ?? Infinity)
  })

  it('goes once the globe covers the screen', () => {
    expect(haloBox({ center: [-120, 45], zoom: 5, projection: 'globe' }, WIDTH, HEIGHT)).toBeNull()
  })

  it('stays while a corner of the screen is off the globe', () => {
    // The globe's middle near the top: the bottom corners are farthest, so the rim is on the screen there.
    const camera: MapCamera = { center: [0, 0], zoom: 2.4, projection: 'globe', offset: { x: 0, y: -300 } }
    const rim = globeRimRadius(2.4, HEIGHT)
    expect(rim).toBeLessThan(Math.hypot(WIDTH / 2, HEIGHT / 2 + 300))
    expect(haloBox(camera, WIDTH, HEIGHT)).not.toBeNull()
  })

  // Android draws the globe a pixel or two short of its rim: from a phone's smallest globe up, the halo covers that.
  it('starts a little inside the rim over the map, and clear further in, so no bare space rings the globe', () => {
    const rim = 1 / (1 + HALO_REACH)
    const strength = (at: number) => {
      const next = HALO_RING_STOPS.findIndex(([offset]) => offset >= at)
      const [from, low] = HALO_RING_STOPS[next - 1]
      const [to, high] = HALO_RING_STOPS[next]
      return low + ((high - low) * (at - from)) / (to - from)
    }
    const smallest = 120
    expect(strength(rim * (1 - 0.7 / smallest))).toBeCloseTo(HALO_STOPS[0][1])
    expect(strength(rim * (1 - 2 / smallest))).toBe(0)
    expect(HALO_RING_STOPS.slice(3)).toEqual(HALO_STOPS.slice(1))
    const offsets = HALO_RING_STOPS.map(([offset]) => offset)
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b))
  })
})
