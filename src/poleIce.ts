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

const band = (from: number, to: number, opacity: number, over: boolean): GeoJSON.Feature => ({
  type: 'Feature',
  properties: { opacity, over },
  geometry: {
    type: 'Polygon',
    coordinates: [[[-180, -to], [180, -to], [180, -from], [-180, -from], [-180, -to]]] // prettier-ignore
  }
})

// Rings side by side, each as strong as the ice's share there: from none at the fade's start to all of it at its end,
// where the last goes on to the pole, easing both ways. Never one over another: each used to reach the pole, 48 deep
// there, all of it drawn by a budget Android phone's graphics chip in every frame (a Stylo 6, 2026-12-28).
function fade(): GeoJSON.Feature[] {
  const shareAt = (step: number) => (step / FADE_STEPS) ** 2 * (3 - (2 * step) / FADE_STEPS)
  const latAt = (step: number) => FADE_FROM + ((FADE_TO - FADE_FROM) * step) / FADE_STEPS
  return Array.from({ length: FADE_STEPS }, (_, index) => {
    const step = index + 1
    return band(latAt(step), step === FADE_STEPS ? POLE : latAt(step + 1), shareAt(step), false)
  })
}

let source: SourceSpecification | null = null

// The last level of OpenFreeMap's tiles.
const LAST_LEVEL = 14

// Made once. In the same tiles as the style's own water, which it's drawn next to: MapLibre cuts its tiles' masks again each
// time a layer is in other tiles than the last, and as one tile at every zoom, as the open sea has to be (openSea.ts), the
// ice was half of what made How Big?'s globe slow on that Stylo 6 (14 frames a second to 20, with the rings).
export function poleIceSource(): SourceSpecification {
  source ??= { type: 'geojson', data: { type: 'FeatureCollection', features: [...fade(), band(CAP_FROM, POLE, 1, true)] }, maxzoom: LAST_LEVEL, tolerance: 0 }
  return source
}

const layer = (id: string, over: boolean, ice: string) => ({ id, type: 'fill', source: POLE_ICE, filter: ['==', ['get', 'over'], over], paint: { 'fill-color': ice, 'fill-opacity': ['get', 'opacity'], 'fill-antialias': false } }) as LayerSpecification

export const poleIceLayer = (ice: string): LayerSpecification => layer(POLE_ICE, false, ice)
export const poleCapLayer = (ice: string): LayerSpecification => layer(POLE_CAP, true, ice)
