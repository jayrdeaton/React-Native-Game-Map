import { globeRimRadius } from '../geo/globe'
import { HALO_REACH, haloBox } from '../geo/halo'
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
})
