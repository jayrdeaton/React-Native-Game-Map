import { panCamera, pinchBase, pinchCamera, zoomAround } from '../geo/camera'
import { clampCenterY, mercatorY, TILE_SIZE } from '../geo/mercator'
import { lerpCamera, projectToScreen, unprojectFromScreen } from '../geo/projection'
import { wrapLon } from '../geo/sphere'

const frame = { center: [0, 0] as [number, number], zoom: 3, width: 400, height: 600 }

describe('zoomAround', () => {
  it('keeps the place under the fingers while zooming', () => {
    const focal = unprojectFromScreen(frame, 100, 150)
    const zoomed = zoomAround(focal, 100, 150, 5, frame.width, frame.height)
    expect(zoomed.zoom).toBe(5)
    const [lon, lat] = unprojectFromScreen({ ...zoomed, width: frame.width, height: frame.height }, 100, 150)
    expect(lon).toBeCloseTo(focal[0], 6)
    expect(lat).toBeCloseTo(focal[1], 6)
  })

  it('stops at the furthest in and out the map goes', () => {
    expect(zoomAround([0, 0], 200, 300, 40, 400, 600).zoom).toBe(16)
    // Out, the world's height fills the map's 600 points, as MapLibre holds it.
    expect(zoomAround([0, 0], 200, 300, -3, 400, 600).zoom).toBeCloseTo(Math.log2(600 / 512), 9)
  })
})

describe('panCamera', () => {
  it('leaves the camera where it is for no drag', () => {
    const view = panCamera(frame, 0, 0, frame.height)
    expect(view.center[0]).toBeCloseTo(0, 9)
    expect(view.center[1]).toBeCloseTo(0, 9)
    expect(view.zoom).toBe(3)
  })

  it('moves the map with the finger: the place under it stays under it', () => {
    const grabbed = unprojectFromScreen(frame, 150, 250)
    const view = panCamera(frame, 60, -40, frame.height)
    const at = projectToScreen({ ...view, width: frame.width, height: frame.height }, grabbed[0], grabbed[1])
    expect(at.x).toBeCloseTo(210, 6)
    expect(at.y).toBeCloseTo(210, 6)
  })
})

describe('pinchCamera', () => {
  const { width, height } = frame

  it('keeps the place between the fingers under them as they spread', () => {
    const base = pinchBase(frame, width, height, 200, 400, 1, 2)
    const view = pinchCamera(base, 220, 380, 2, width, height)
    expect(view.zoom).toBeCloseTo(4, 9)
    const at = projectToScreen({ ...view, width, height }, base.focal[0], base.focal[1])
    expect(at.x).toBeCloseTo(220, 6)
    expect(at.y).toBeCloseTo(380, 6)
  })

  it("doesn't move the map when a finger lifts, measured afresh from there", () => {
    // Two fingers 150 points apart, their middle at (200, 400). On iOS the pinch goes on when one
    // lifts, and its middle jumps to the other, at (275, 400): measured from the first base, the map
    // jumped 75 points.
    const base = pinchBase(frame, width, height, 200, 400, 1.2, 2)
    const before = pinchCamera(base, 200, 400, 1.2, width, height)
    const jumped = pinchCamera(base, 275, 400, 1.2, width, height)
    expect(projectToScreen({ ...jumped, width, height }, base.focal[0], base.focal[1]).x).toBeCloseTo(275, 6)
    // Measured afresh with one finger: the map stays where it was, then follows that finger.
    const afresh = pinchBase(before, width, height, 275, 400, 1.2, 1)
    const still = pinchCamera(afresh, 275, 400, 1.2, width, height)
    expect(still.center[0]).toBeCloseTo(before.center[0], 9)
    expect(still.center[1]).toBeCloseTo(before.center[1], 9)
    expect(still.zoom).toBeCloseTo(before.zoom, 9)
    const followed = pinchCamera(afresh, 285, 400, 1.2, width, height)
    expect(projectToScreen({ ...followed, width, height }, afresh.focal[0], afresh.focal[1]).x).toBeCloseTo(285, 6)
  })
})

describe('clampCenterY', () => {
  it('keeps the top of the world at the top of the map', () => {
    const zoom = 2
    const halfView = 300 / (TILE_SIZE * 2 ** zoom)
    expect(clampCenterY(0, zoom, 600)).toBeCloseTo(halfView, 9)
    expect(clampCenterY(mercatorY(30), zoom, 600)).toBeCloseTo(mercatorY(30), 9)
  })

  it('centers a world shorter than the map', () => {
    expect(clampCenterY(0.2, 0, 900)).toBe(0.5)
  })
})

describe('wrapLon', () => {
  it('brings a longitude back within -180 to 180', () => {
    expect(wrapLon(190)).toBe(-170)
    expect(wrapLon(-200)).toBe(160)
    expect(wrapLon(45)).toBe(45)
  })
})

describe('lerpCamera', () => {
  const from = { center: [10, 20] as [number, number], zoom: 2 }
  const to = { center: [30, 50] as [number, number], zoom: 6 }

  it('starts and ends exactly where asked', () => {
    const start = lerpCamera(from, to, 0)
    expect(start.center[0]).toBe(10)
    expect(start.center[1]).toBeCloseTo(20, 9)
    expect(start.zoom).toBe(2)
    const end = lerpCamera(from, to, 1)
    expect(end.center[0]).toBeCloseTo(30, 9)
    expect(end.center[1]).toBeCloseTo(50, 9)
    expect(end.zoom).toBe(6)
  })

  it('zooms evenly on the way', () => {
    expect(lerpCamera(from, to, 0.5).zoom).toBe(4)
  })

  it('goes the short way round the world', () => {
    const across = lerpCamera({ center: [170, 0], zoom: 3 }, { center: [-170, 0], zoom: 3 }, 0.5)
    expect(wrapLon(across.center[0])).toBeCloseTo(-180, 9)
  })
})
