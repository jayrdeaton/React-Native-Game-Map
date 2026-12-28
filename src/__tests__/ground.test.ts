import type { StyleSpecification } from '@maplibre/maplibre-react-native'

import { GROUNDS, groundSpace, groundStyle, MAP_INK, SPACE, TERRAIN_SLOT, terrainSources } from '../ground'
import { OPEN_SEA } from '../openSea'
import { POLE_CAP, POLE_ICE, poleIceSource } from '../poleIce'
import { fallbackStyle, withClearBorders, withLayerSlot } from '../useMapStyle'

// Positron cut down to a layer of each kind the ground paints, in its own order: the ice and the woods over the water.
const layer = (id: string, type: string, sourceLayer: string, paint: object = {}) => ({ id, type, source: 'openmaptiles', 'source-layer': sourceLayer, paint })
const style = {
  version: 8,
  sources: { openmaptiles: { type: 'vector', url: 'x' }, ne2_shaded: { type: 'raster', tiles: ['x'] } },
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#111' } }, layer('park', 'fill', 'park', { 'fill-color': '#121' }), layer('water', 'fill', 'water', { 'fill-color': '#222', 'fill-antialias': false }), layer('landcover_glacier', 'fill', 'landcover', { 'fill-color': '#333', 'fill-opacity': 0.5 }), layer('landuse_residential', 'fill', 'landuse', { 'fill-color': '#555' }), layer('landcover_wood', 'fill', 'landcover', { 'fill-color': '#444', 'fill-pattern': 'wood-pattern' }), layer('landuse_park', 'fill', 'landuse', { 'fill-color': '#666' }), layer('waterway', 'line', 'waterway', { 'line-color': '#777' }), layer('boundary_3', 'line', 'boundary', { 'line-color': '#888' }), layer('water_name_point_label', 'symbol', 'water_name', { 'text-color': '#495e91', 'text-halo-width': 1.5 }), layer('label_city', 'symbol', 'place', { 'text-color': '#000' })]
} as unknown as StyleSpecification
const ids = (of: StyleSpecification) => of.layers.map((each) => each.id)
const paintOf = (of: StyleSpecification, id: string) => of.layers.find((each) => each.id === id)?.paint as Record<string, unknown> | undefined

// WCAG's contrast between two hex colors.
function contrast(a: string, b: string): number {
  const [x, y] = [a, b].map((color) => {
    const [r, g, bl] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  })
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

describe('groundStyle', () => {
  const { vivid, muted } = GROUNDS

  it("paints OpenFreeMap's land, water, ice, woods and parks, and leaves out the towns", () => {
    const colored = groundStyle(style, vivid)
    expect(paintOf(colored, 'background')).toEqual({ 'background-color': vivid.land })
    expect(paintOf(colored, 'water')).toEqual({ 'fill-color': vivid.water, 'fill-antialias': false })
    expect(paintOf(colored, 'landcover_glacier')).toEqual({ 'fill-color': vivid.cover?.ice, 'fill-opacity': 0.5 })
    expect(paintOf(colored, 'landcover_wood')).toEqual({ 'fill-color': vivid.cover?.wood })
    expect(paintOf(colored, 'park')).toEqual({ 'fill-color': vivid.cover?.park })
    expect(paintOf(colored, 'landuse_park')).toEqual({ 'fill-color': vivid.cover?.park })
    expect(paintOf(colored, 'waterway')).toEqual({ 'line-color': vivid.water })
    expect(paintOf(colored, 'boundary_3')).toEqual({ 'line-color': '#888' })
    expect(ids(colored)).not.toContain('landuse_residential')
  })

  it("names the water in a pale blue that reads on the deep sea, and leaves the land's names", () => {
    const colored = groundStyle(style, vivid)
    expect(paintOf(colored, 'water_name_point_label')).toEqual({ 'text-color': vivid.cover?.waterName, 'text-halo-color': vivid.cover?.waterNameHalo, 'text-halo-width': 1.5 })
    expect(paintOf(colored, 'label_city')).toEqual({ 'text-color': '#000' })
    // Positron's own dark blue is about 1:1 on it.
    expect(contrast('#495e91', vivid.water)).toBeLessThan(1.2)
    expect(contrast(vivid.cover!.waterName, vivid.water)).toBeGreaterThan(4.5)
    expect(contrast(vivid.cover!.waterName, vivid.cover!.waterNameHalo)).toBeGreaterThan(4.5)
  })

  it('puts what grows on the land under the terrain and the water, in color', () => {
    expect(ids(groundStyle(style, vivid))).toEqual(['background', 'park', 'landcover_glacier', 'landcover_wood', 'landuse_park', TERRAIN_SLOT, POLE_ICE, 'water', OPEN_SEA, POLE_CAP, 'waterway', 'boundary_3', 'water_name_point_label', 'label_city'])
  })

  it("changes nothing in Muted but the hidden slot under the water, the open sea over it and the South Pole's ice", () => {
    const quiet = groundStyle(style, muted)
    expect(quiet.layers.filter((each) => ![TERRAIN_SLOT, OPEN_SEA, POLE_ICE, POLE_CAP].includes(each.id))).toEqual(style.layers)
    expect(ids(quiet).slice(ids(quiet).indexOf(TERRAIN_SLOT), ids(quiet).indexOf(POLE_CAP) + 1)).toEqual([TERRAIN_SLOT, POLE_ICE, 'water', OPEN_SEA, POLE_CAP])
    expect(quiet.layers.find((each) => each.id === TERRAIN_SLOT)?.layout).toEqual({ visibility: 'none' })
  })

  it("fades the ice in toward the South Pole, all of it by the tiles' last row, and only its last strip over the water", () => {
    const { features } = (poleIceSource() as unknown as { data: GeoJSON.FeatureCollection<GeoJSON.Polygon, { opacity: number; over: boolean }> }).data
    const under = features.filter((each) => !each.properties.over)
    const shares = under.map((each) => each.properties.opacity)
    expect(shares.every((share, index) => index === 0 || share > shares[index - 1])).toBe(true)
    expect(shares[0]).toBeLessThan(0.01)
    expect(shares.at(-1)).toBeCloseTo(1)
    const northOf = (each: (typeof features)[number]) => Math.max(...each.geometry.coordinates[0].map(([, lat]) => lat))
    expect(features.filter((each) => each.properties.over).map((each) => each.properties.opacity)).toEqual([1])
    expect(northOf(features.at(-1)!)).toBeLessThan(-84)
    expect(northOf(features.at(-1)!)).toBeGreaterThan(-85.05)
  })

  // One over another, each is drawn again under all the next: slow on a budget phone.
  it("draws the ice in rings that meet and never overlap, down to the pole, in the same tiles as the style's water", () => {
    const { data, maxzoom } = poleIceSource() as unknown as { data: GeoJSON.FeatureCollection<GeoJSON.Polygon, { over: boolean }>; maxzoom: number }
    const rings = data.features.filter((each) => !each.properties.over).map((each) => each.geometry.coordinates[0].map(([, lat]) => lat))
    rings.forEach((lats, index) => expect(Math.min(...lats)).toBe(index === rings.length - 1 ? -90 : Math.max(...rings[index + 1])))
    expect(maxzoom).toBe(14)
  })

  // The relief's lightest and darkest land and its sands, as MapLibre draws them (sampled from its tiles at zoom 2).
  it("has borders that read on its terrain, where Positron's grey is lost, the countries' darker than the states'", () => {
    const terrain = ['#ffffff', '#a8d8a8', '#f0f0a8', '#90d890', '#f0d8a8', '#c0c0c0']
    expect(vivid.borders).toEqual({ country: 'hsl(0,0%,42%)', state: 'hsl(0,0%,56%)' })
    // The same greys, as hex.
    for (const land of [vivid.land, ...terrain]) {
      expect(contrast('#6b6b6b', land)).toBeGreaterThan(2.9)
      expect(contrast('#8f8f8f', land)).toBeGreaterThan(1.75)
    }
    expect(contrast('#b3b3b3', '#90d890')).toBeLessThan(1.3)
    const bordered = withClearBorders(groundStyle(style, vivid), vivid.borders)
    expect(paintOf(bordered, 'boundary_3')).toEqual({ 'line-color': 'hsl(0,0%,56%)' })
    expect(paintOf(withClearBorders(groundStyle(style, muted), muted.borders), 'boundary_3')).toEqual({ 'line-color': '#888' })
  })

  it('leaves the blank style offline as it is', () => {
    const blank = fallbackStyle(vivid.land)
    expect(groundStyle(blank, vivid)).toBe(blank)
  })
})

describe('terrainSources', () => {
  const layerOf = (name: 'vivid' | 'muted', ready = true) => terrainSources(groundStyle(style, GROUNDS[name]), GROUNDS[name], ready)[0].layers[0]

  it("draws the style's own relief under its water, whose sea is white in the picture", () => {
    expect(terrainSources(groundStyle(style, GROUNDS.vivid), GROUNDS.vivid, true).map((source) => source.styleSource)).toEqual(['ne2_shaded'])
    expect(layerOf('vivid')).toMatchObject({ id: 'terrain', type: 'raster', beforeId: TERRAIN_SLOT, layout: { visibility: 'visible' } })
  })

  // The water over the picture is fetched apart from it.
  it('is fetched unseen till the map has drawn', () => {
    const opacity = (ready: boolean) => (layerOf('vivid', ready).paint as { 'raster-opacity': number[] })['raster-opacity'][4]
    expect(opacity(false)).toBeGreaterThan(0)
    expect(opacity(false)).toBeLessThan(1 / 255)
    expect(opacity(true)).toBe(1)
  })

  // A mounted layer given another to go under crashes MapLibre React Native on Android.
  it('stays where it is in Muted, hidden', () => {
    expect(layerOf('muted')).toEqual({ ...layerOf('vivid'), layout: { visibility: 'none' } })
  })

  it("is under an app's own layers, which go in a slot further up", () => {
    const slotted = withLayerSlot(groundStyle(style, GROUNDS.vivid), 'app-slot')
    expect(ids(slotted).indexOf(TERRAIN_SLOT)).toBeLessThan(ids(slotted).indexOf('app-slot'))
    expect(terrainSources(slotted, GROUNDS.vivid, true)).toHaveLength(1)
  })

  it("has none offline, or on a style the ground hasn't painted", () => {
    expect(terrainSources(fallbackStyle('#fff'), GROUNDS.vivid, true)).toEqual([])
    expect(terrainSources(style, GROUNDS.vivid, true)).toEqual([])
  })
})

describe('the space and the ink', () => {
  it("is black with stars round either ground, in the ground's own glow", () => {
    for (const ground of Object.values(GROUNDS)) expect(groundSpace(ground)).toEqual({ color: SPACE, halo: ground.glow.color, haloStrength: ground.glow.strength, stars: true })
  })

  it('reads on the land, and in its halo', () => {
    expect(contrast(MAP_INK.text, GROUNDS.vivid.land)).toBeGreaterThan(7)
    expect(contrast(MAP_INK.variant, MAP_INK.halo)).toBeGreaterThan(7)
  })
})
