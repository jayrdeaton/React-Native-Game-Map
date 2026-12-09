// The shapes the map code works with.

export type LonLat = [number, number]

export type GeoPolygon = { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] }
