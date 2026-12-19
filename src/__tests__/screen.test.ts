import { projectToScreen } from '../geo/projection'
import { distanceToEdges, inPolygons, inRing, projectPolygons } from '../geo/screen'

const square = (x: number, y: number, size: number) => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
  [x, y]
]

describe('inRing and inPolygons', () => {
  it('finds a point inside a ring and not outside it', () => {
    expect(inRing(square(0, 0, 10), 5, 5)).toBe(true)
    expect(inRing(square(0, 0, 10), 15, 5)).toBe(false)
  })

  it("leaves out a polygon's holes, and looks in every polygon", () => {
    const framed = [square(0, 0, 10), square(3, 3, 4)]
    expect(inPolygons([framed], 1, 1)).toBe(true)
    expect(inPolygons([framed], 5, 5)).toBe(false)
    expect(inPolygons([framed, [square(20, 0, 5)]], 22, 2)).toBe(true)
  })

  it('measures how far a point is from the nearest edge', () => {
    expect(distanceToEdges([[square(0, 0, 10)]], 13, 5)).toBeCloseTo(3, 6)
  })
})

describe('projectPolygons', () => {
  const frame = { center: [-100, 40] as [number, number], zoom: 4, width: 400, height: 300 }

  it('puts the camera center in the middle of the map', () => {
    const [[[point]]] = projectPolygons([[[[-100, 40]]]], frame)
    expect(point[0]).toBeCloseTo(200, 6)
    expect(point[1]).toBeCloseTo(150, 6)
  })

  it('draws a shape across the antimeridian in the copy of the world nearest the camera', () => {
    const near = { ...frame, center: [179, 0] as [number, number] }
    const [[[point]]] = projectPolygons([[[[-179, 0]]]], near)
    expect(point[0]).toBeCloseTo(projectToScreen(near, 181, 0).x, 6)
  })
})
