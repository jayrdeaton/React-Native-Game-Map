import { isStyleSource, type MapLayer, type MapSource } from './mapSources'

// The part of maplibre-gl's Map that syncSources uses, so it can be tested without a browser.
export type SyncTarget = {
  getSource(id: string): { setData(data: GeoJSON.FeatureCollection): unknown } | undefined
  addSource(id: string, source: { type: 'geojson'; data: GeoJSON.FeatureCollection; tolerance?: number }): unknown
  removeSource(id: string): unknown
  getLayer(id: string): unknown
  addLayer(layer: object, beforeId?: string): unknown
  removeLayer(id: string): unknown
  moveLayer(id: string, beforeId?: string): unknown
  setPaintProperty(layerId: string, name: string, value: unknown): unknown
  setLayoutProperty(layerId: string, name: string, value: unknown): unknown
  setFilter(layerId: string, filter: unknown): unknown
  setLayerZoomRange(layerId: string, minzoom: number, maxzoom: number): unknown
}

// What syncSources last put on the map's current style: each source's data and each layer as it was given, and the
// layers' order. Start a new one for each style, since a new style drops them all.
export type Synced = {
  data: Map<string, GeoJSON.FeatureCollection | undefined>
  layers: Map<string, MapLayer>
  order: string[]
}

export function newSynced(): Synced {
  return { data: new Map(), layers: new Map(), order: [] }
}

const MAX_ZOOM = 24

function syncLayer(map: SyncTarget, layer: MapLayer, sourceId: string, synced: Synced) {
  const previous = synced.layers.get(layer.id)
  if (!map.getLayer(layer.id)) {
    const { beforeId, ...spec } = layer
    map.addLayer({ ...spec, source: sourceId }, beforeId && map.getLayer(beforeId) ? beforeId : undefined)
  } else if (previous && previous !== layer) {
    updateLayer(map, layer, previous)
  }
  synced.layers.set(layer.id, layer)
}

function updateLayer(map: SyncTarget, layer: MapLayer, previous: MapLayer) {
  const paint: Record<string, unknown> = { ...previous.paint, ...layer.paint }
  for (const name of Object.keys(paint)) map.setPaintProperty(layer.id, name, (layer.paint as Record<string, unknown> | undefined)?.[name])
  const layout: Record<string, unknown> = { ...previous.layout, ...layer.layout }
  for (const name of Object.keys(layout)) map.setLayoutProperty(layer.id, name, (layer.layout as Record<string, unknown> | undefined)?.[name])
  if (layer.filter !== previous.filter) map.setFilter(layer.id, layer.filter ?? null)
  if (layer.minzoom !== previous.minzoom || layer.maxzoom !== previous.maxzoom) map.setLayerZoomRange(layer.id, layer.minzoom ?? 0, layer.maxzoom ?? MAX_ZOOM)
}

// Brings the map's style up to `sources`: adds what's missing (on top of the style, or under a layer's beforeId),
// sends a source's data again only when it's a new object, updates a layer given anew, takes away what's no longer
// listed, and keeps the layers in the order listed. An animated source starts from `animated`'s latest data and is
// kept up to date by MapSurface itself. A style source's layers are drawn from the style's own source of that name,
// and left out while the style has none.
export function syncSources(map: SyncTarget, sources: readonly MapSource[], synced: Synced, animated: ReadonlyMap<string, GeoJSON.FeatureCollection>) {
  const listedSources = new Set(sources.map((source) => source.id))
  const listedLayers = new Set(sources.flatMap((source) => source.layers.map((layer) => layer.id)))

  for (const id of [...synced.layers.keys()]) {
    if (listedLayers.has(id)) continue
    if (map.getLayer(id)) map.removeLayer(id)
    synced.layers.delete(id)
  }
  for (const id of [...synced.data.keys()]) {
    if (listedSources.has(id)) continue
    if (map.getSource(id)) map.removeSource(id)
    synced.data.delete(id)
  }

  for (const source of sources) {
    if (isStyleSource(source)) {
      if (!map.getSource(source.styleSource)) continue
      for (const layer of source.layers) syncLayer(map, layer, source.styleSource, synced)
      continue
    }
    const data = source.data
    const existing = map.getSource(source.id)
    if (!existing) {
      const start = data ?? animated.get(source.id) ?? { type: 'FeatureCollection', features: [] }
      map.addSource(source.id, { type: 'geojson', data: start, ...(source.tolerance === undefined ? {} : { tolerance: source.tolerance }) })
    } else if (data && synced.data.get(source.id) !== data) {
      existing.setData(data)
    }
    synced.data.set(source.id, data)

    for (const layer of source.layers) syncLayer(map, layer, source.id, synced)
  }

  // A new layer goes on top, or right under its `beforeId`, which is where it belongs when it's listed after every layer
  // already there that goes to the same place. Otherwise (one listed in between, or the sources reordered) every layer
  // is put back in the order listed: first the ones on top, then the ones under another, which may be one of those.
  const order = sources.flatMap((source) => source.layers).filter((layer) => synced.layers.has(layer.id))
  const ids = order.map((layer) => layer.id)
  const under = (id: string) => {
    const beforeId = synced.layers.get(id)?.beforeId
    return beforeId && map.getLayer(beforeId) ? beforeId : undefined
  }
  const kept = synced.order.filter((id) => listedLayers.has(id))
  const inPlace = [...new Set(ids.map(under))].every((place) => {
    const listed = ids.filter((id) => under(id) === place)
    return kept.filter((id) => under(id) === place).every((id, index) => listed[index] === id)
  })
  if (!inPlace) {
    for (const id of ids) if (!under(id)) map.moveLayer(id)
    for (const id of ids) if (under(id)) map.moveLayer(id, under(id))
  }
  synced.order = ids
}
