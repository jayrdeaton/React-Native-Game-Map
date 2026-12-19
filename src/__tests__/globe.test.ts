import { panCamera, pinchBase, pinchCamera, zoomAround } from '../geo/camera'
import { GLOBE_FOV, globeCameraDistance, globeRadius, globeRimRadius, mapLibreZoom, onNearSide, zoomForRim } from '../geo/globe'
import { type MapCamera, type MapFrame, mercatorBoundsInView, mercatorX, mercatorY, TILE_SIZE } from '../geo/mercator'
import { boundsInView, fitCamera, lerpCamera, minZoomFor, pointsPerDegree, projectToScreen, unprojectFromScreen, worldCamera } from '../geo/projection'
import { projectPolygons } from '../geo/screen'
import type { LonLat } from '../geo/types'

const globe = (center: LonLat, zoom: number, width = 400, height = 800): MapFrame => ({ center, zoom, width, height, projection: 'globe' })

// A box of the map from its west, south, east and north edges in degrees.
const box = (west: number, south: number, east: number, north: number) => ({ minX: mercatorX(west), maxX: mercatorX(east), minY: mercatorY(north), maxY: mercatorY(south) })

describe('the globe on the screen', () => {
  it('puts the camera’s middle in the middle of the map', () => {
    const at = projectToScreen(globe([30, 50], 3), 30, 50)
    expect(at.x).toBeCloseTo(200, 9)
    expect(at.y).toBeCloseTo(400, 9)
  })

  it('draws east to the right and north up', () => {
    const frame = globe([0, 0], 3)
    expect(projectToScreen(frame, 10, 0).x).toBeGreaterThan(200)
    expect(projectToScreen(frame, 0, 10).y).toBeLessThan(400)
  })

  it('finds the place under a point it drew there', () => {
    const frame = globe([-100, 40], 2.5)
    for (const place of [
      [-100, 40],
      [-120, 50],
      [-70, 20],
      [-100, 80],
      [-150, 10]
    ] as LonLat[]) {
      const at = projectToScreen(frame, place[0], place[1])
      const back = unprojectFromScreen(frame, at.x, at.y)
      expect(back[0]).toBeCloseTo(place[0], 6)
      expect(back[1]).toBeCloseTo(place[1], 6)
    }
  })

  it('keeps a place its size anywhere on the globe: a degree is as many points over Norway as over Kenya', () => {
    const across = (center: LonLat) => {
      const frame = globe(center, 4)
      return projectToScreen(frame, center[0], center[1] + 0.01).y - projectToScreen(frame, center[0], center[1]).y
    }
    const pointsPerHundredth = (globeRadius(4) * Math.PI) / 180 / 100
    expect(-across([37, 0])).toBeCloseTo(pointsPerHundredth, 4)
    expect(-across([10, 62])).toBeCloseTo(pointsPerHundredth, 4)
  })

  it('sees as far as the tangents from the camera, and puts what’s round the back on that rim', () => {
    const frame = globe([0, 0], 1.5)
    const rim = globeRimRadius(1.5, 800)
    expect(onNearSide(frame, 80, 0)).toBe(true)
    expect(onNearSide(frame, 100, 0)).toBe(false)
    const back = projectToScreen(frame, 120, 30)
    expect(Math.hypot(back.x - 200, back.y - 400)).toBeCloseTo(rim, 6)
    // The rim's farthest point seen is just short of 90 degrees round: the camera isn't infinitely far.
    const edge = projectToScreen(frame, 89, 0)
    expect(edge.x - 200).toBeLessThan(rim + 1e-9)
  })

  it('gives a point off the globe the nearest point of its rim', () => {
    const frame = globe([0, 0], 0)
    const [lon, lat] = unprojectFromScreen(frame, 399, 400)
    expect(lat).toBeCloseTo(0, 6)
    expect(lon).toBeGreaterThan(75)
    expect(lon).toBeLessThan(90)
  })

  it('stands the camera where maplibre-gl does, set by its field of view and the map’s height', () => {
    expect(globeCameraDistance(800)).toBeCloseTo(400 / Math.tan(GLOBE_FOV / 2), 9)
    expect(GLOBE_FOV).toBeCloseTo((36.87 * Math.PI) / 180, 4)
  })

  it('turns a rim size into a zoom and back', () => {
    expect(globeRimRadius(zoomForRim(150, 800), 800)).toBeCloseTo(150, 6)
  })
})

describe('mapLibreZoom', () => {
  it('grows the globe’s zoom by 1 / cos of its middle’s latitude, as MapLibre scales its globe', () => {
    expect(mapLibreZoom({ center: [0, 0], zoom: 3, projection: 'globe' })).toBeCloseTo(3, 9)
    expect(mapLibreZoom({ center: [0, 60], zoom: 3, projection: 'globe' })).toBeCloseTo(2, 9)
    expect(mapLibreZoom({ center: [0, -60], zoom: 3, projection: 'globe' })).toBeCloseTo(2, 9)
  })

  it('leaves a flat map’s zoom alone', () => {
    expect(mapLibreZoom({ center: [0, 60], zoom: 3 })).toBe(3)
  })
})

describe('the globe’s camera', () => {
  it('zooms about a point, keeping the place under it', () => {
    const frame = globe([20, 45], 3)
    const focal = unprojectFromScreen(frame, 120, 300)
    const zoomed = zoomAround(focal, 120, 300, 4.5, 400, 800, undefined, { projection: 'globe' })
    expect(zoomed.projection).toBe('globe')
    expect(zoomed.zoom).toBe(4.5)
    const at = projectToScreen({ ...zoomed, width: 400, height: 800 }, focal[0], focal[1])
    expect(at.x).toBeCloseTo(120, 6)
    expect(at.y).toBeCloseTo(300, 6)
  })

  it('stops zooming out at a third of the map’s height across', () => {
    const zoom = minZoomFor(800, 'globe')
    expect(globeRimRadius(zoom, 800)).toBeCloseTo(800 / 6, 6)
    expect(zoomAround([0, 0], 200, 400, -5, 400, 800, undefined, { projection: 'globe' }).zoom).toBeCloseTo(zoom, 9)
  })

  it('pans the middle of the map with the finger, the globe keeping its size', () => {
    const start: MapCamera = { center: [10, 20], zoom: 3, projection: 'globe' }
    expect(panCamera(start, 0, 0, 800)).toEqual(start)
    const down = panCamera(start, 0, 100, 800)
    expect(down.center[1]).toBeCloseTo(20 + (100 * 360) / (TILE_SIZE * 8), 9)
    expect(down.zoom).toBe(3)
    const right = panCamera(start, 100, 0, 800)
    expect(right.center[0]).toBeLessThan(10)
    expect(right.center[1]).toBe(20)
  })

  it('pans no further north than Web Mercator’s edge, where the tiles stop', () => {
    expect(panCamera({ center: [0, 80], zoom: 2, projection: 'globe' }, 0, 10000, 800).center[1]).toBeCloseTo(85.0511, 4)
  })

  it('pinches about the fingers', () => {
    const view: MapCamera = { center: [-90, 35], zoom: 2, projection: 'globe' }
    const base = pinchBase(view, 400, 800, 250, 350, 1, 2)
    expect(base.projection).toBe('globe')
    const same = pinchCamera(base, 250, 350, 1, 400, 800)
    expect(same.center[0]).toBeCloseTo(-90, 6)
    expect(same.center[1]).toBeCloseTo(35, 6)
    const spread = pinchCamera(base, 250, 350, 2, 400, 800)
    expect(spread.zoom).toBeCloseTo(3, 9)
    const at = projectToScreen({ ...spread, width: 400, height: 800 }, base.focal[0], base.focal[1])
    expect(at.x).toBeCloseTo(250, 6)
    expect(at.y).toBeCloseTo(350, 6)
  })

  it('moves the short way round the world', () => {
    const halfway = lerpCamera({ center: [170, 0], zoom: 2, projection: 'globe' }, { center: [-170, 20], zoom: 4, projection: 'globe' }, 0.5)
    expect(Math.abs(halfway.center[0])).toBeCloseTo(180, 9)
    expect(halfway.center[1]).toBeCloseTo(10, 9)
    expect(halfway.zoom).toBeCloseTo(3, 9)
    expect(halfway.projection).toBe('globe')
  })
})

describe('fitting on the globe', () => {
  const padding = { top: 100, right: 20, bottom: 150, left: 20 }

  it('frames a box as large as it goes, all of it on the near side inside the padding', () => {
    const europe = box(-24.5, 35, 69, 71)
    const camera = fitCamera(europe, 400, 800, 1, padding, 'globe')
    expect(camera.projection).toBe('globe')
    const frame = { ...camera, width: 400, height: 800 }
    expect(boundsInView(europe, frame, padding)).toBe(true)
    // A little closer and it no longer fits.
    expect(boundsInView(europe, { ...frame, zoom: camera.zoom + 0.1 }, padding)).toBe(false)
  })

  it('frames the box’s middle in the middle of the padded part', () => {
    const camera = fitCamera(box(-10, 40, 10, 50), 400, 800, 0.9, padding, 'globe')
    const middle = projectToScreen({ ...camera, width: 400, height: 800 }, 0, 45)
    expect(middle.x).toBeCloseTo(200, 6)
    expect(middle.y).toBeCloseTo(100 + 550 / 2, 6)
  })

  it('shows the whole globe for the whole world, its rim at the fill of the smaller side', () => {
    const camera = fitCamera(box(-169, -56, 191, 84), 400, 800, 0.9, padding, 'globe')
    expect(globeRimRadius(camera.zoom, 800)).toBeCloseTo((360 * 0.9) / 2, 6)
    expect(worldCamera(400, 800, 'globe').projection).toBe('globe')
  })

  it('frames a box across the 180th meridian in one piece', () => {
    const fiji = box(176, -21, 182, -15)
    const camera = fitCamera(fiji, 400, 800, 0.9, padding, 'globe')
    expect(Math.abs(Math.abs(camera.center[0]) - 179)).toBeLessThan(1)
    expect(boundsInView(fiji, { ...camera, width: 400, height: 800 }, padding)).toBe(true)
  })

  it('draws the globe round the middle of the padded part, so a box above a panel low on the screen fits there', () => {
    // A loadout's room: the header above, a sheet over the lower two thirds.
    const room = { top: 72, right: 16, bottom: 600, left: 16 }
    const allFifty = box(-187.5, 18.9, -66.9, 71.4)
    const camera = fitCamera(allFifty, 402, 874, 0.82, room, 'globe')
    expect(camera.offset?.x).toBeCloseTo(0, 9)
    expect(camera.offset?.y).toBeCloseTo((72 + 874 - 600) / 2 - 437, 9)
    expect(boundsInView(allFifty, { ...camera, width: 402, height: 874 }, room)).toBe(true)
    // The camera's middle is drawn at the room's middle.
    const middle = projectToScreen({ ...camera, width: 402, height: 874 }, camera.center[0], camera.center[1])
    expect(middle.y).toBeCloseTo((72 + 874 - 600) / 2, 6)
  })

  it('leaves a camera framed in the whole map without an offset', () => {
    expect(fitCamera(box(-10, 40, 10, 50), 400, 800, 0.9, undefined, 'globe').offset).toBeUndefined()
  })

  it('knows a box round the back isn’t in view', () => {
    const frame = globe([0, 0], 1)
    expect(boundsInView(box(-5, -5, 5, 5), frame)).toBe(true)
    expect(boundsInView(box(170, -5, 179, 5), frame)).toBe(false)
  })
})

describe('a globe camera with an offset', () => {
  const frame = { ...globe([20, 50], 3), offset: { x: 30, y: -120 } }

  it('draws its middle there, and finds what it drew', () => {
    const middle = projectToScreen(frame, 20, 50)
    expect(middle.x).toBeCloseTo(frame.width / 2 + 30, 6)
    expect(middle.y).toBeCloseTo(frame.height / 2 - 120, 6)
    const at = projectToScreen(frame, 31, 44)
    const back = unprojectFromScreen(frame, at.x, at.y)
    expect(back[0]).toBeCloseTo(31, 6)
    expect(back[1]).toBeCloseTo(44, 6)
  })

  it('keeps it through a zoom, a pan, a pinch and a move', () => {
    const zoomed = zoomAround([25, 47], 150, 250, 4, frame.width, frame.height, undefined, frame)
    expect(zoomed.offset).toEqual(frame.offset)
    const kept = projectToScreen({ ...zoomed, width: frame.width, height: frame.height }, 25, 47)
    expect(kept.x).toBeCloseTo(150, 6)
    expect(kept.y).toBeCloseTo(250, 6)
    expect(panCamera(frame, 10, 10, frame.height).offset).toEqual(frame.offset)
    const base = pinchBase(frame, frame.width, frame.height, 200, 300, 1, 2)
    expect(pinchCamera(base, 200, 300, 2, frame.width, frame.height).offset).toEqual(frame.offset)
    const halfway = lerpCamera({ center: [0, 0], zoom: 2, projection: 'globe' }, frame, 0.5)
    expect(halfway.offset).toEqual({ x: 15, y: -60 })
  })
})

describe('the flat map’s view', () => {
  it('knows a box in view, in the copy of the world nearest the camera', () => {
    const frame: MapFrame = { center: [175, 0], zoom: 3, width: 400, height: 800 }
    expect(mercatorBoundsInView(box(176, -5, 182, 5), frame)).toBe(true)
    expect(mercatorBoundsInView(box(-184, -5, -178, 5), frame)).toBe(true)
    expect(mercatorBoundsInView(box(100, -5, 110, 5), frame)).toBe(false)
    expect(boundsInView(box(176, -5, 182, 5), frame)).toBe(true)
  })
})

describe('pointsPerDegree', () => {
  it('stretches a degree by 1 / cos(latitude) on the flat map, and not on the globe', () => {
    const flat = pointsPerDegree({ center: [0, 0], zoom: 2 }, 60)
    const round = pointsPerDegree({ center: [0, 0], zoom: 2, projection: 'globe' }, 60)
    expect(flat).toBeCloseTo((TILE_SIZE * 4) / 360 / 0.5, 6)
    expect(round).toBeCloseTo((TILE_SIZE * 4) / 360, 6)
  })
})

describe('outlines on the globe', () => {
  it('keeps a shape round the back on the rim', () => {
    const frame = globe([0, 0], 1)
    const rim = globeRimRadius(1, 800)
    const square = [
      [
        [150, -10],
        [160, -10],
        [160, 10],
        [150, 10],
        [150, -10]
      ]
    ]
    const [[ring]] = projectPolygons([square], frame)
    for (const [x, y] of ring) expect(Math.hypot(x - 200, y - 400)).toBeCloseTo(rim, 6)
  })
})
