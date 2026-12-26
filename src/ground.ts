import type { LayerSpecification, StyleSpecification } from '@maplibre/maplibre-react-native'
import type { SharedValue } from 'react-native-reanimated'

import type { MapLayer, MapSource, MapSpace } from './mapSources'
import { OPEN_SEA, openSeaLayer, openSeaSource } from './openSea'
import { POLE_ICE, poleCapLayer, poleIceLayer, poleIceSource } from './poleIce'
import { SEA_FLOOR, SEA_FLOOR_FADE_FROM_ZOOM, SEA_FLOOR_FADE_TO_ZOOM, seaFloorLayer, seaFloorSource } from './seaFloor'
import type { BorderColors } from './useMapStyle'

// The ground: what the map under everything is painted in, so every app on it looks the same (AtlasTastic, 2026-12-21
// and 22, and How Big?). Vivid is a deep blue sea and green land with its terrain, Muted OpenFreeMap's own greys, both
// painted on Positron (useMapStyle's light style) in light and dark mode alike (Jay, 2026-12-21: "the globe should
// always look the same", light and dark changing only the app's own surfaces).
export type Ground = {
  land: string
  water: string
  // The sea at the coast and the lakes, where the ground has a sea floor (seaFloor.ts): the light blue of its shelves, which
  // the water is drawn in so that the two meet with no seam. The deep sea is `water`.
  shallows?: string
  // `poleIce` is the terrain picture's own ice as it's drawn round the South Pole (poleIce.ts).
  // What else the style draws, in color: ice, woods and parks on the land, and the seas' and lakes' names, which
  // Positron has in a dark blue that a deep sea swallows. Without it (Muted) the style is left as OpenFreeMap has it.
  cover?: { ice: string; poleIce: string; wood: string; park: string; waterName: string; waterNameHalo: string }
  // Borders that read on the terrain, for withClearBorders: Positron's 70% grey is lost on it (1.2:1 on its greens and
  // sands). State and province lines are lighter than the countries', which they'd crowd out at a continent's zoom.
  // None in Muted, where they're Positron's own.
  borders?: BorderColors
  // The thin atmosphere round the globe, and how much stronger than the halo's soft shade it is (MapSpace's haloStrength).
  glow: { color: string; strength: number }
}

export type GroundName = 'vivid' | 'muted'

// The land is kept pale and the sea a deep ocean blue, so a shape in a color of its own at part strength stands apart
// from both. Muted's land and water are Positron's own, given here for what an app draws beside or over them.
export const GROUNDS: Record<GroundName, Ground> = {
  vivid: { land: '#e4eed8', water: '#25689f', shallows: '#5996bb', cover: { ice: '#ffffff', poleIce: '#f8faff', wood: '#d3e3c4', park: '#d9e8ca', waterName: '#e3f0fb', waterNameHalo: '#1b4f7c' }, borders: { country: 'hsl(0,0%,42%)', state: 'hsl(0,0%,56%)' }, glow: { color: '#79c0ff', strength: 3.6 } },
  muted: { land: 'rgb(242,243,240)', water: 'rgb(194,200,202)', glow: { color: '#d0d4d6', strength: 2.4 } }
}

// What's drawn on the map in neutral colors, the same in both modes as the map is: lines and words, and their halo.
export const MAP_INK = { text: '#1c1b1f', variant: '#49454f', halo: '#ffffff' } as const

// The space round the globe: black, with stars, whatever the ground.
export const SPACE = '#000000'

// MapSurface's `space` for a ground: black with stars, and the ground's glow round the globe.
export function groundSpace(ground: Ground, haloShown?: SharedValue<number>): MapSpace {
  return { color: SPACE, halo: ground.glow.color, haloStrength: ground.glow.strength, stars: true, ...(haloShown ? { haloShown } : {}) }
}

// A hidden layer groundStyle puts just under the style's water, whatever the ground: the terrain goes under it
// (terrainSources), and an app's own layers that go over the terrain and under the water take the water's id as their
// `beforeId`, so neither depends on which was added first.
export const TERRAIN_SLOT = 'terrain-slot'

// Natural Earth's shaded relief, a picture OpenFreeMap serves and both its styles list as a source that none of their
// layers draw. Public domain, so it needs no credit.
const RELIEF_SOURCE = 'ne2_shaded'

type StyleLayer = StyleSpecification['layers'][number]

const sourceLayerOf = (layer: StyleLayer) => ('source-layer' in layer ? layer['source-layer'] : undefined)
const isWater = (layer: StyleLayer) => layer.type === 'fill' && sourceLayerOf(layer) === 'water'
// What the style paints on the land: under the terrain, where it draws them all, and so under the water.
const LAND_PARTS = new Set(['park', 'landcover', 'landuse'])

// What a layer of the ground is painted in, or null to leave it out: the towns, gray patches that read as smudges on
// colored land. Undefined for a layer that keeps its own color (the borders, the roads, the towns' names).
function groundColor(layer: StyleLayer, ground: Ground): string | null | undefined {
  const { cover } = ground
  if (!cover) return undefined
  if (layer.type === 'background') return ground.land
  const part = sourceLayerOf(layer)
  if (part === 'water' || part === 'waterway') return ground.water
  if (part === 'park') return cover.park
  if (part === 'landcover') return /ice|glacier/.test(layer.id) ? cover.ice : cover.wood
  if (part === 'landuse') return layer.id.includes('park') ? cover.park : null
  return undefined
}

// The water under a sea floor: the light blue of the coasts, going to the deep sea's as the picture over it fades, so that
// close in the sea is one plain blue.
const shallowWater = (shallows: string, water: string) => ['interpolate', ['linear'], ['zoom'], SEA_FLOOR_FADE_FROM_ZOOM, shallows, SEA_FLOOR_FADE_TO_ZOOM, water]

function painted(layer: StyleLayer, ground: Ground, shallows?: string): StyleLayer | null {
  if (shallows && isWater(layer)) return { ...layer, paint: { ...layer.paint, 'fill-color': shallowWater(shallows, ground.water) } } as StyleLayer
  // The rivers with it, or they'd be darker than the lakes they run into.
  if (shallows && layer.type === 'line' && sourceLayerOf(layer) === 'waterway') return { ...layer, paint: { ...layer.paint, 'line-color': shallowWater(shallows, ground.water) } } as StyleLayer
  const color = groundColor(layer, ground)
  if (color === null) return null
  // The names on the water, along a river or over a sea.
  const part = sourceLayerOf(layer)
  if (ground.cover && layer.type === 'symbol' && (part === 'water_name' || part === 'waterway')) return { ...layer, paint: { ...layer.paint, 'text-color': ground.cover.waterName, 'text-halo-color': ground.cover.waterNameHalo } }
  if (color === undefined) return layer
  if (layer.type === 'background') return { ...layer, paint: { ...layer.paint, 'background-color': color } }
  if (layer.type === 'line') return { ...layer, paint: { ...layer.paint, 'line-color': color } }
  if (layer.type !== 'fill') return layer
  // Dark draws its woods with a gray pattern, which would hide the color.
  const { 'fill-pattern': _pattern, ...paint } = layer.paint ?? {}
  return { ...layer, paint: { ...paint, 'fill-color': color } }
}

// The style painted in a ground's colors: OpenFreeMap's own layers, so the coasts, lakes and rivers are drawn as before,
// with a hidden layer under its water for the terrain to go under (TERRAIN_SLOT). In color its ice, woods and parks go
// under that too, so the terrain is drawn over them (Positron has them over the water, and the ice hid the relief of
// Greenland and Antarctica). Right over the water go the open sea (openSea.ts), never seen for itself, and with `seaFloor`
// (useSeaFloor's) the sea floor, hidden in Muted, where nothing else changes, then the last of the South Pole's ice, the rest of it under
// the water (poleIce.ts). A style with no sources (the blank one
// offline) is handed back as it is: it has no land to paint.
export function groundStyle(style: StyleSpecification, ground: Ground, seaFloor?: string | null): StyleSpecification {
  if (Object.keys(style.sources).length === 0) return style
  const shallows = seaFloor ? ground.shallows : undefined
  const layers = style.layers.flatMap((layer) => painted(layer, ground, shallows) ?? [])
  const water = layers.findIndex(isWater)
  if (water < 0) return { ...style, layers }
  const slot: LayerSpecification = { id: TERRAIN_SLOT, type: 'background', layout: { visibility: 'none' } }
  const poleIce = ground.cover?.poleIce ?? ground.land
  const over: LayerSpecification[] = [openSeaLayer(ground.water, shallows !== undefined), ...(seaFloor ? [seaFloorLayer(shallows !== undefined)] : []), poleCapLayer(poleIce)]
  const sources = { ...style.sources, [OPEN_SEA]: openSeaSource(), [POLE_ICE]: poleIceSource(), ...(seaFloor ? { [SEA_FLOOR]: seaFloorSource(seaFloor) } : {}) }
  const onLand = (layer: StyleLayer) => ground.cover !== undefined && LAND_PARTS.has(sourceLayerOf(layer) ?? '') && layer.type !== 'symbol'
  const after = layers.slice(water + 1)
  return { ...style, sources, layers: [...layers.slice(0, water), ...after.filter(onLand), slot, poleIceLayer(poleIce), layers[water], ...over, ...after.filter((layer) => !onLand(layer))] }
}

// The terrain's strength over the ground's land: full, and a little livelier than Natural Earth draws it (AtlasTastic;
// Jay, 2026-12-21: the colored globe was "kind of dull"). The picture has no more detail past zoom 5 (its tiles stop at
// 6, drawn at twice their size), so it fades into the land from there.
const RELIEF = { opacity: 1, saturation: 0.35, contrast: 0.12 }
export const TERRAIN_FADE_FROM_ZOOM = 5.5
export const TERRAIN_FADE_TO_ZOOM = 8
// How long it takes to come in once the map has drawn.
export const TERRAIN_FADE_MS = 300

// How strong it is while it waits for the map to draw: not seen (under one shade of 255), but its tiles are fetched, which
// MapLibre Native doesn't do for a picture of no strength at all.
const UNSEEN = 0.003

// The land in its own colors (forests, deserts, mountains and ice), for MapSurface's `sources`, with a style from
// groundStyle: Natural Earth's shaded relief, under the style's own water, which covers the picture's white sea. Pass
// `ready` once the map has drawn the style (MapSurface's onReady): the picture and the water are fetched apart, and with
// the picture there first the globe had a white sea till the water came (AtlasTastic on the iOS simulator, 2026-12-21).
// In Muted it's there, hidden, and fetches nothing, so going from one ground to the other changes no layer's place, only
// whether it's seen. None on a style without the picture (offline's).
export function terrainSources(style: StyleSpecification, ground: Ground, ready: boolean): MapSource[] {
  if (!style.sources[RELIEF_SOURCE] || !style.layers.some((layer) => layer.id === TERRAIN_SLOT)) return []
  const relief: MapLayer = {
    id: 'terrain',
    type: 'raster',
    beforeId: TERRAIN_SLOT,
    layout: { visibility: ground.cover ? 'visible' : 'none' },
    paint: {
      'raster-opacity': ['interpolate', ['linear'], ['zoom'], TERRAIN_FADE_FROM_ZOOM, ready ? RELIEF.opacity : UNSEEN, TERRAIN_FADE_TO_ZOOM, 0],
      'raster-opacity-transition': { duration: TERRAIN_FADE_MS, delay: 0 },
      'raster-saturation': RELIEF.saturation,
      'raster-contrast': RELIEF.contrast
    }
  }
  return [{ id: 'terrain', styleSource: RELIEF_SOURCE, layers: [relief] }]
}
