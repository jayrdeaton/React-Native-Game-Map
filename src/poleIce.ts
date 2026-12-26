import type { LayerSpecification, SourceSpecification } from '@maplibre/maplibre-react-native'

// The South Pole's ice, in a style from groundStyle: its source, and its two layers. The first is under the style's
// water and over the terrain, the second over the water.
export const POLE_ICE = 'pole-ice'
export const POLE_CAP = 'pole-cap'

// The map's tiles stop at 85 degrees, and a globe's cap is their last row stretched to the pole: at the South Pole a
// starburst of the terrain picture's last row, with a blue wedge of the Ross Ice Shelf, which the tiles have as water
// (Jay, 2026-12-26: "Is there anything we can do to fix this seam?"). No picture can be drawn there, being stretched the
// same way, only one color. It's all ice, so ice is drawn over that row and stretches to the pole in its place.
//
// One color alone showed as a disc on the ice round it, whose texture stopped at its edge (Jay, the same day: "it doesnt
// match the surrounding texture"). So the texture fades into it, over FADE_FROM to FADE_TO, as the plateau round the pole
// does smooth out. That's under the water, which it would fog; over the water the ice is only the last strip.
const FADE_FROM = 73
const FADE_TO = 84.6
const FADE_STEPS = 48
const CAP_FROM = 84.6
const POLE = 90

const band = (from: number, opacity: number, over: boolean): GeoJSON.Feature => ({
  type: 'Feature',
  properties: { opacity, over },
  geometry: {
    type: 'Polygon',
    coordinates: [[[-180, -POLE], [180, -POLE], [180, -from], [-180, -from], [-180, -POLE]]] // prettier-ignore
  }
})

// Bands that lie over each other, each as strong as takes the ice from the last one's share to its own: none at the
// fade's start to all of it at its end, easing both ways.
function fade(): GeoJSON.Feature[] {
  const shareAt = (step: number) => (step / FADE_STEPS) ** 2 * (3 - (2 * step) / FADE_STEPS)
  return Array.from({ length: FADE_STEPS }, (_, index) => {
    const before = shareAt(index)
    return band(FADE_FROM + ((FADE_TO - FADE_FROM) * (index + 1)) / FADE_STEPS, (shareAt(index + 1) - before) / (1 - before), false)
  })
}

let source: SourceSpecification | null = null

// Made once, and one tile at every zoom, as the open sea is (openSea.ts).
export function poleIceSource(): SourceSpecification {
  source ??= { type: 'geojson', data: { type: 'FeatureCollection', features: [...fade(), band(CAP_FROM, 1, true)] }, maxzoom: 0, tolerance: 0 }
  return source
}

const layer = (id: string, over: boolean, ice: string) => ({ id, type: 'fill', source: POLE_ICE, filter: ['==', ['get', 'over'], over], paint: { 'fill-color': ice, 'fill-opacity': ['get', 'opacity'], 'fill-antialias': false } }) as LayerSpecification

export const poleIceLayer = (ice: string): LayerSpecification => layer(POLE_ICE, false, ice)
export const poleCapLayer = (ice: string): LayerSpecification => layer(POLE_CAP, true, ice)
