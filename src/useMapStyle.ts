import type { FilterSpecification, LayerSpecification, StyleSpecification } from '@maplibre/maplibre-react-native'
import { useEffect, useMemo, useState } from 'react'

import type { MapLayer, MapSource } from './mapSources'

// The map underneath is OpenFreeMap's (openfreemap.org): free, with no account or key, drawn from OpenStreetMap.
// Positron is its light, quiet style and Dark its dark one. OpenStreetMap's license asks for its credit wherever the
// map is shown ("© OpenStreetMap"), which is the app's to show: MapSurface turns MapLibre's own attribution off.
export const MAP_STYLE_URLS = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark'
} as const

// Each style is fetched once a session. A failure isn't kept, so the next time a map mounts it tries again.
const loadedStyles = new Map<string, Promise<StyleSpecification>>()

function loadStyle(url: string): Promise<StyleSpecification> {
  let loading = loadedStyles.get(url)
  if (!loading) {
    loading = fetch(url).then((response) => {
      if (!response.ok) throw new Error(`Map style ${url} returned ${response.status}`)
      return response.json() as Promise<StyleSpecification>
    })
    loading.catch(() => loadedStyles.delete(url))
    loadedStyles.set(url, loading)
  }
  return loading
}

// How long the map waits for its style before it comes up on the blank one, the real style taking over if it comes
// later. A failing connection can take 15 seconds or more to give up (a TLS error on the iOS simulator, 2026-12-06),
// all of it with no map on the screen.
export const STYLE_WAIT_MS = 4000

// A blank map in one color, for when OpenFreeMap can't be reached: whatever the app draws on the map still draws.
export function fallbackStyle(backgroundColor: string): StyleSpecification {
  return { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': backgroundColor } }] }
}

// Whether the style can draw text: it needs glyphs, which the blank fallback hasn't got. A symbol layer with text on a
// style without them fails to draw, so leave names out of the sources on such a style.
export function canDrawNames(style: StyleSpecification): boolean {
  return typeof style.glyphs === 'string'
}

function sourceLayerOf(layer: StyleSpecification['layers'][number]): string | undefined {
  return 'source-layer' in layer ? layer['source-layer'] : undefined
}

// The start of the style's closing run of name layers, for drawing under the map's names (a layer's `beforeId`) while
// the roads, borders and water go under what's drawn. Not simply its first name layer: Dark names its water before
// drawing roads and borders, which would then go over it. Undefined on a style with no names.
export function lastLabelsStart(style: StyleSpecification): string | undefined {
  let index = style.layers.length
  while (index > 0 && style.layers[index - 1].type === 'symbol') index--
  return style.layers[index]?.id
}

// The style without its names: every symbol layer goes.
export function withoutLabels(style: StyleSpecification): StyleSpecification {
  return { ...style, layers: style.layers.filter((layer) => layer.type !== 'symbol') }
}

// The style with a hidden layer of the app's own, `id`, at the start of its closing run of names (lastLabelsStart), or
// last in a style without names (withoutLabels, the blank fallback): a slot that the app's layers always go under, by
// giving it as their `beforeId`. So their `beforeId` never changes, whatever the style: in Positron and Dark the first
// name layer has a different id, and with the names gone there's none. A layer's `beforeId` changed on a mounted layer
// crashes MapLibre React Native 11.5 on Android: set to none, it dereferences the null id (`addBelow(mBelowLayerID!!)`
// in MLRNLayer.kt), and set to another id while a new style loads, it can read a style that isn't there yet (`style!!`
// in MLRNMapView.waitForLayer). Google Play rejected How Big? 1.0.0 for it: its Place names switch took the names away
// from under its places (2026-12-10). Trim the style first, then add the slot: withoutLabels keeps it (it's a
// background layer), now last.
export function withLayerSlot(style: StyleSpecification, id: string): StyleSpecification {
  const slot: LayerSpecification = { id, type: 'background', layout: { visibility: 'none' } }
  const names = lastLabelsStart(style)
  const at = names === undefined ? style.layers.length : style.layers.findIndex((layer) => layer.id === names)
  return { ...style, layers: [...style.layers.slice(0, at), slot, ...style.layers.slice(at)] }
}

// Positron draws state and province lines (`boundary_3`, admin levels 3 to 6) only from zoom 8, closer in than a state
// is usually framed (about zoom 5 or 6). OpenFreeMap's tiles carry them from zoom 2, and below zoom 8 they hold admin
// level 4 alone (checked over Nebraska: no county lines), so lifting the floor brings in the states and provinces and
// nothing else.
const STATE_LINE_LAYERS = new Set(['boundary_3'])

// Dark draws its borders at every zoom but only a shade off its land (rgb 12): states at 1.4:1, countries at 1.3:1,
// where Positron's are 1.87:1 and 1.89:1 (measured on the map's own pixels, the Dakotas and the Canadian border at
// zoom 4.5). These grays give Dark the same, 1.86:1 and 1.89:1; its country lines are blurred, so they need a lighter
// gray to read as strongly.
const DARK_BORDER_COLORS: Record<string, string> = {
  boundary_state: 'hsl(0,0%,34%)',
  'boundary_country_z0-4': 'hsl(0,0%,38%)',
  'boundary_country_z5-': 'hsl(0,0%,38%)'
}

// The style with its state and province lines at every zoom, and Dark's borders as clear as Positron's (How Big?,
// 2026-12-11: "why am I not seeing state lines?"). With `colors`, the borders are drawn in them instead: a ground's own
// (GROUNDS' `borders`), dark enough for its terrain.
export type BorderColors = { country: string; state: string }

export function withClearBorders(style: StyleSpecification, colors?: BorderColors): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((layer) => {
      const color = colors && sourceLayerOf(layer) === 'boundary' ? (STATE_LINE_LAYERS.has(layer.id) ? colors.state : colors.country) : DARK_BORDER_COLORS[layer.id]
      const drawn = color && layer.type === 'line' ? { ...layer, paint: { ...layer.paint, 'line-color': color } } : layer
      if (!STATE_LINE_LAYERS.has(layer.id)) return drawn
      const { minzoom: _minzoom, ...rest } = drawn
      return rest as LayerSpecification
    })
  }
}

// The style without its borders: Positron draws countries (`boundary_2`), states down to admin level 6 (`boundary_3`)
// and disputed ones from the `boundary` source layer, Dark the same as `boundary_state` and `boundary_country_*`.
// Coastlines are the water's edge, so they stay.
export function withoutBoundaries(style: StyleSpecification): StyleSpecification {
  return { ...style, layers: style.layers.filter((layer) => sourceLayerOf(layer) !== 'boundary') }
}

// The style without roads, railways, airports and buildings. Water, rivers, land cover and parks stay.
export function withoutRoads(style: StyleSpecification): StyleSpecification {
  const roads = new Set(['transportation', 'aeroway', 'building'])
  return { ...style, layers: style.layers.filter((layer) => !roads.has(sourceLayerOf(layer) ?? '')) }
}

// The style without rivers: the river lines (the `waterway` source layer) and the wide rivers' water (the `water`
// layer's `river` class, drawn as their banks once the map is zoomed in). Lakes and the sea stay. Many rivers are
// borders (the Mississippi, the Ohio, the Rhine), so a map that hides borders hides these too (AtlasTastic, 2026-12-07).
export function withoutRivers(style: StyleSpecification): StyleSpecification {
  const layers = style.layers
    .filter((layer) => sourceLayerOf(layer) !== 'waterway')
    .map((layer) => {
      if (layer.type !== 'fill' || sourceLayerOf(layer) !== 'water') return layer
      const notRiver: FilterSpecification = ['!=', ['get', 'class'], 'river']
      return { ...layer, filter: layer.filter ? (['all', layer.filter, notRiver] as FilterSpecification) : notRiver }
    })
  return { ...style, layers }
}

// A part of the style the app can take out of it (withoutBoundaries, withoutRivers) and draw back with MapSurface's
// `sources`, so the map shows it or hides it as the app likes without loading its style again (AtlasTastic's one map,
// whose setup screen shows the borders and whose Medium and Hard boards hide them and the rivers).
export type StylePart = 'boundaries' | 'rivers'

const RIVER: FilterSpecification = ['==', ['get', 'class'], 'river']
const DRAWN_TYPES = new Set(['fill', 'line', 'circle', 'symbol'])

// The layers that draw a part of `style`, as style sources for MapSurface's `sources`, one for each of the style's
// sources they're drawn from, in the style's order: its borders (the `boundary` source layer), or its rivers (the
// `waterway` source layer, and the wide rivers' water as a copy of each `water` fill layer of the `river` class alone,
// named `<layer>-river`). Each keeps its own id, so list it with the style trimmed of the same part, never the whole
// style. None on a style without them (the blank one offline).
export function styleLayersOf(style: StyleSpecification, part: StylePart): MapSource[] {
  const groups = new Map<string, MapLayer[]>()
  for (const layer of style.layers) {
    if (!DRAWN_TYPES.has(layer.type) || !('source' in layer)) continue
    const sourceLayer = sourceLayerOf(layer)
    let drawn: StyleSpecification['layers'][number] | null = null
    if (part === 'boundaries' && sourceLayer === 'boundary') drawn = layer
    if (part === 'rivers' && sourceLayer === 'waterway') drawn = layer
    if (part === 'rivers' && sourceLayer === 'water' && layer.type === 'fill') drawn = { ...layer, id: `${layer.id}-river`, filter: layer.filter ? (['all', layer.filter, RIVER] as FilterSpecification) : RIVER }
    if (!drawn || !('source' in drawn)) continue
    const { source, ...rest } = drawn
    const group = groups.get(source) ?? []
    group.push(rest as MapLayer)
    groups.set(source, group)
  }
  return [...groups].map(([source, layers]) => ({ id: `${part}:${source}`, styleSource: source, layers }))
}

// OpenFreeMap's style for light or dark, fetched here rather than handed to the map as a URL so the app can trim it
// (the functions above, in a useMemo of its own) and fall back to a blank style in `fallbackColor` offline rather than
// showing nothing. Null until the fetch settles or STYLE_WAIT_MS passes, whichever comes first: after the wait the
// blank style, which the real one replaces when it comes. On a switch between light and dark the old style stays until
// the new one is in, so the map isn't torn down in between. The blank style is one object per color, so a fetch that
// fails after the wait doesn't hand the map a new one to redraw.
export function useMapStyle(dark: boolean, fallbackColor: string): StyleSpecification | null {
  const url = dark ? MAP_STYLE_URLS.dark : MAP_STYLE_URLS.light
  const [loaded, setLoaded] = useState<StyleSpecification | null>(null)
  const [failed, setFailed] = useState(false)
  const [waited, setWaited] = useState(false)

  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      if (current) setWaited(true)
    }, STYLE_WAIT_MS)
    loadStyle(url)
      .then((style) => {
        if (!current) return
        setLoaded(style)
        setFailed(false)
      })
      .catch(() => {
        if (current) setFailed(true)
      })
      .finally(() => clearTimeout(timer))
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [url])

  const fallback = useMemo(() => fallbackStyle(fallbackColor), [fallbackColor])
  return failed || (!loaded && waited) ? fallback : loaded
}
