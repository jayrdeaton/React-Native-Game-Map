import { FLIGHT_MAX_MS, FLIGHT_MIN_MS, flightMs, latFromMercatorY, type MapCamera, mercatorBounds, mercatorX, mercatorY, TILE_SIZE } from '../geo/mercator'
import { fitCamera, minZoomFor, projectToScreen, unprojectFromScreen, worldCamera } from '../geo/projection'

describe('mercator', () => {
  it('puts the equator and the prime meridian in the middle of the world', () => {
    expect(mercatorX(0)).toBe(0.5)
    expect(mercatorY(0)).toBeCloseTo(0.5, 12)
    expect(mercatorY(85.0511)).toBeCloseTo(0, 4)
    expect(latFromMercatorY(mercatorY(47.3))).toBeCloseTo(47.3, 9)
  })

  it('projects to the screen and back', () => {
    const frame = { center: [-98, 39] as [number, number], zoom: 3.4, width: 360, height: 420 }
    const point = projectToScreen(frame, -80, 25)
    const [lon, lat] = unprojectFromScreen(frame, point.x, point.y)
    expect(lon).toBeCloseTo(-80, 9)
    expect(lat).toBeCloseTo(25, 9)
    // The camera's center is the middle of the map.
    expect(projectToScreen(frame, -98, 39)).toEqual({ x: 180, y: 210 })
  })

  it('fits bounds to the side that runs out first', () => {
    const bounds = mercatorBounds([
      [
        [
          [
            [-10, -10],
            [10, -10],
            [10, 10],
            [-10, 10],
            [-10, -10]
          ]
        ]
      ]
    ])
    const camera = fitCamera(bounds, 300, 600, 0.9)
    const worldSize = TILE_SIZE * 2 ** camera.zoom
    expect((bounds.maxX - bounds.minX) * worldSize).toBeCloseTo(270, 6)
    expect(camera.center[0]).toBeCloseTo(0, 9)
    expect(camera.center[1]).toBeCloseTo(0, 9)
  })

  it('shows the whole world before anything is compared', () => {
    expect(worldCamera(1024, 300).zoom).toBeCloseTo(1, 9)
    expect(worldCamera(300, 256).zoom).toBe(0)
    // A phone's map is taller than it's wide: the world's height fills it, as MapLibre holds it.
    expect(worldCamera(400, 1024).zoom).toBeCloseTo(1, 9)
  })
})

describe('fitCamera with padding', () => {
  it('centers the bounds in the part of the map the padding leaves clear', () => {
    const bounds = mercatorBounds([
      [
        [
          [
            [-10, -10],
            [10, -10],
            [10, 10],
            [-10, 10],
            [-10, -10]
          ]
        ]
      ]
    ])
    const padding = { top: 100, right: 0, bottom: 200, left: 0 }
    const camera = fitCamera(bounds, 300, 800, 0.9, padding)
    const frame = { ...camera, width: 300, height: 800 }
    const top = projectToScreen(frame, 0, 10).y
    const bottom = projectToScreen(frame, 0, -10).y
    // The middle of what's left clear: 100 + (800 - 100 - 200) / 2.
    expect((top + bottom) / 2).toBeCloseTo(350, 6)
    expect(projectToScreen(frame, -10, 0).x).toBeCloseTo(15, 6)
  })
})

describe('fitCamera at the edge of the world', () => {
  it("frames a pair reaching the map's top without looking past it, as MapLibre would hold it", () => {
    // Up to 84°N, more than a screen's height of the world above the middle of the bounds.
    const square = [
      [
        [-20, 30],
        [40, 30],
        [40, 84],
        [-20, 84],
        [-20, 30]
      ]
    ]
    const bounds = mercatorBounds([[square]])
    const height = 800
    const camera = fitCamera(bounds, 400, height, 0.85, { top: 60, right: 0, bottom: 300, left: 0 })
    const top = projectToScreen({ ...camera, width: 400, height }, 0, latFromMercatorY(0))
    // The world's top edge at the screen's: unclamped it came 63 points down.
    expect(top.y).toBeCloseTo(0, 2)
  })
})

describe('minZoomFor', () => {
  it("goes no further out than the world's height filling the map's, as MapLibre holds it", () => {
    expect(minZoomFor(1024)).toBeCloseTo(1, 9)
    expect(minZoomFor(300)).toBe(0)
    const box = (west: number, south: number, east: number, north: number) =>
      mercatorBounds([
        [
          [
            [
              [west, south],
              [east, south],
              [east, north],
              [west, north],
              [west, south]
            ]
          ]
        ]
      ])
    expect(fitCamera(box(0, 0, 1, 1), 400, 1024, 0.85).zoom).toBeGreaterThanOrEqual(1)
    expect(fitCamera(box(-170, -80, 170, 80), 400, 1024, 0.85).zoom).toBeCloseTo(1, 9)
  })
})

describe('flightMs', () => {
  const texas: MapCamera = { center: [-99, 31], zoom: 5 }

  it('takes the least time for a flight that barely moves', () => {
    expect(flightMs(texas, texas, 400)).toBe(FLIGHT_MIN_MS)
  })

  it('takes longer the farther it goes', () => {
    const oklahoma: MapCamera = { center: [-97, 35], zoom: 5 }
    const nigeria: MapCamera = { center: [8, 9], zoom: 5 }
    expect(flightMs(texas, oklahoma, 400)).toBeGreaterThan(FLIGHT_MIN_MS)
    expect(flightMs(texas, nigeria, 400)).toBeGreaterThan(flightMs(texas, oklahoma, 400))
  })

  it('goes the short way round the world', () => {
    const eastOfTheLine: MapCamera = { center: [179, 0], zoom: 4 }
    const westOfTheLine: MapCamera = { center: [-179, 0], zoom: 4 }
    expect(flightMs(eastOfTheLine, westOfTheLine, 400)).toBeLessThan(flightMs(eastOfTheLine, { center: [0, 0], zoom: 4 }, 400))
  })

  it('never takes longer than the most', () => {
    expect(flightMs({ center: [0, 0], zoom: 0 }, { center: [120, 60], zoom: 16 }, 400)).toBe(FLIGHT_MAX_MS)
  })
})
