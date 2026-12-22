import type { MapLayer, MapSource } from '../mapSources'
import { newSynced, syncSources, type SyncTarget } from '../syncSources'

const collection = (name: string): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name }, geometry: { type: 'Point', coordinates: [0, 0] } }] })

// A stand-in for maplibre-gl's map: its sources' data, its layers in drawing order, and every call made.
function fakeMap(styleLayers: string[] = [], styleSources: string[] = []) {
  const sources = new Map<string, { data: GeoJSON.FeatureCollection; tolerance?: number }>(styleSources.map((id) => [id, { data: collection(id) }]))
  const layers: { id: string; spec: Record<string, unknown> }[] = styleLayers.map((id) => ({ id, spec: { id } }))
  const calls: string[] = []
  const indexOf = (id: string) => layers.findIndex((layer) => layer.id === id)
  const map: SyncTarget = {
    getSource: (id) => {
      const source = sources.get(id)
      return source
        ? {
            setData: (data) => {
              calls.push(`setData ${id}`)
              source.data = data
            }
          }
        : undefined
    },
    addSource: (id, source) => {
      calls.push(`addSource ${id}`)
      sources.set(id, source)
    },
    removeSource: (id) => {
      calls.push(`removeSource ${id}`)
      sources.delete(id)
    },
    getLayer: (id) => (indexOf(id) >= 0 ? layers[indexOf(id)] : undefined),
    addLayer: (spec, beforeId) => {
      const layer = { id: (spec as { id: string }).id, spec: spec as Record<string, unknown> }
      calls.push(`addLayer ${layer.id}${beforeId ? ` before ${beforeId}` : ''}`)
      if (beforeId) layers.splice(indexOf(beforeId), 0, layer)
      else layers.push(layer)
    },
    removeLayer: (id) => {
      calls.push(`removeLayer ${id}`)
      layers.splice(indexOf(id), 1)
    },
    moveLayer: (id, beforeId) => {
      const [layer] = layers.splice(indexOf(id), 1)
      if (beforeId) layers.splice(indexOf(beforeId), 0, layer)
      else layers.push(layer)
    },
    setPaintProperty: (id, name, value) => {
      calls.push(`paint ${id} ${name}=${JSON.stringify(value)}`)
    },
    setLayoutProperty: (id, name, value) => {
      calls.push(`layout ${id} ${name}=${JSON.stringify(value)}`)
    },
    setFilter: (id, filter) => {
      calls.push(`filter ${id} ${JSON.stringify(filter)}`)
    },
    setLayerZoomRange: (id, minzoom, maxzoom) => {
      calls.push(`zoom ${id} ${minzoom}-${maxzoom}`)
    }
  }
  return { map, sources, order: () => layers.map((layer) => layer.id), calls }
}

const fill = (id: string, color = '#f00'): MapLayer => ({ id, type: 'fill', paint: { 'fill-color': color } })
const line = (id: string): MapLayer => ({ id, type: 'line', paint: { 'line-width': 1 } })

describe('syncSources', () => {
  it('adds every source and its layers on top of the style, in order', () => {
    const fake = fakeMap(['background', 'roads'])
    const holes = collection('holes')
    syncSources(fake.map, [{ id: 'holes', data: holes, tolerance: 0, layers: [fill('holes-fill'), line('holes-line')] }], newSynced(), new Map())
    expect(fake.sources.get('holes')).toEqual({ type: 'geojson', data: holes, tolerance: 0 })
    expect(fake.order()).toEqual(['background', 'roads', 'holes-fill', 'holes-line'])
  })

  it('sends a source its data again only when it is a new object', () => {
    const fake = fakeMap()
    const synced = newSynced()
    const first = collection('first')
    const layers = [fill('a-fill')]
    syncSources(fake.map, [{ id: 'a', data: first, layers }], synced, new Map())
    fake.calls.length = 0
    syncSources(fake.map, [{ id: 'a', data: first, layers }], synced, new Map())
    expect(fake.calls).toEqual([])
    const second = collection('second')
    syncSources(fake.map, [{ id: 'a', data: second, layers }], synced, new Map())
    expect(fake.calls).toEqual(['setData a'])
    expect(fake.sources.get('a')?.data).toBe(second)
  })

  it('starts an animated source from its latest data', () => {
    const fake = fakeMap()
    const held = collection('held')
    const source = { id: 'held', animatedData: { value: held }, layers: [fill('held-fill')] } as unknown as MapSource
    syncSources(fake.map, [source], newSynced(), new Map([['held', held]]))
    expect(fake.sources.get('held')?.data).toBe(held)
  })

  it('starts an animated source empty when it has no data yet', () => {
    const fake = fakeMap()
    const source = { id: 'held', animatedData: { value: collection('unread') }, layers: [] } as unknown as MapSource
    syncSources(fake.map, [source], newSynced(), new Map())
    expect(fake.sources.get('held')?.data).toEqual({ type: 'FeatureCollection', features: [] })
  })

  it('updates a layer given anew, setting what it dropped back to the default', () => {
    const fake = fakeMap()
    const synced = newSynced()
    const data = collection('a')
    syncSources(fake.map, [{ id: 'a', data, layers: [{ id: 'a-line', type: 'line', paint: { 'line-color': '#f00', 'line-opacity': 0.5 }, layout: { 'line-cap': 'round' } }] }], synced, new Map())
    fake.calls.length = 0
    syncSources(fake.map, [{ id: 'a', data, layers: [{ id: 'a-line', type: 'line', paint: { 'line-color': '#00f' }, filter: ['==', ['get', 'kind'], 'river'], minzoom: 4 }] }], synced, new Map())
    expect(fake.calls).toEqual(['paint a-line line-color="#00f"', 'paint a-line line-opacity=undefined', 'layout a-line line-cap=undefined', 'filter a-line ["==",["get","kind"],"river"]', 'zoom a-line 4-24'])
  })

  it('leaves a layer given as the same object alone', () => {
    const fake = fakeMap()
    const synced = newSynced()
    const sources: MapSource[] = [{ id: 'a', data: collection('a'), layers: [fill('a-fill')] }]
    syncSources(fake.map, sources, synced, new Map())
    fake.calls.length = 0
    syncSources(fake.map, sources, synced, new Map())
    expect(fake.calls).toEqual([])
  })

  it('takes away the layers and sources no longer listed', () => {
    const fake = fakeMap()
    const synced = newSynced()
    const kept: MapSource = { id: 'kept', data: collection('kept'), layers: [fill('kept-fill')] }
    syncSources(fake.map, [kept, { id: 'names', data: collection('names'), layers: [{ id: 'names', type: 'symbol' }] }, { id: 'lines', data: collection('lines'), layers: [line('lines-a'), line('lines-b')] }], synced, new Map())
    fake.calls.length = 0
    syncSources(fake.map, [kept, { id: 'lines', data: collection('lines'), layers: [line('lines-a')] }], synced, new Map())
    // lines-a is a new object too, so its paint is set again (maplibre-gl skips a value that hasn't changed).
    expect(fake.calls).toEqual(['removeLayer names', 'removeLayer lines-b', 'removeSource names', 'setData lines', 'paint lines-a line-width=1'])
    expect(fake.order()).toEqual(['kept-fill', 'lines-a'])
  })

  it('puts a layer listed between others in its place', () => {
    const fake = fakeMap(['background'])
    const synced = newSynced()
    const bottom: MapSource = { id: 'bottom', data: collection('bottom'), layers: [fill('bottom-fill')] }
    const top: MapSource = { id: 'top', data: collection('top'), layers: [fill('top-fill')] }
    syncSources(fake.map, [bottom, top], synced, new Map())
    syncSources(fake.map, [bottom, { id: 'middle', data: collection('middle'), layers: [fill('middle-fill')] }, top], synced, new Map())
    expect(fake.order()).toEqual(['background', 'bottom-fill', 'middle-fill', 'top-fill'])
  })

  it('draws a layer under the style layer it names, or on top when the style has no such layer', () => {
    const fake = fakeMap(['background', 'place_city'])
    syncSources(
      fake.map,
      [
        {
          id: 'a',
          data: collection('a'),
          layers: [
            { ...fill('under'), beforeId: 'place_city' },
            { ...fill('top'), beforeId: 'missing' }
          ]
        }
      ],
      newSynced(),
      new Map()
    )
    expect(fake.order()).toEqual(['background', 'under', 'place_city', 'top'])
    expect(fake.calls).toContain('addLayer under before place_city')
    expect(fake.sources.get('a')).toBeDefined()
  })

  // AtlasTastic's loadout, 2026-12-21: the place picked went under the terrain with every new pick.
  it('keeps a layer under the one of ours it names, as what is drawn there comes and goes and the rest are put in order', () => {
    const { map, order, calls } = fakeMap(['water'])
    const synced = newSynced()
    const layer = (id: string, beforeId?: string): MapSource => ({ id, data: collection(id), layers: [{ id, type: 'fill', beforeId }] })
    const [terrain, board, loose] = [layer('terrain'), layer('board'), layer('loose')]
    const sync = (...sources: MapSource[]) => syncSources(map, sources, synced, new Map())
    sync(board, layer('japan', 'loose'), loose)
    expect(order()).toEqual(['water', 'board', 'japan', 'loose'])
    calls.length = 0
    sync(board, layer('italy', 'loose'), loose)
    expect(order()).toEqual(['water', 'board', 'italy', 'loose'])
    expect(calls).toEqual(['removeLayer japan', 'removeSource japan', 'addSource italy', 'addLayer italy before loose'])
    sync(terrain, board, layer('france', 'loose'), loose)
    expect(order()).toEqual(['water', 'terrain', 'board', 'france', 'loose'])
  })

  it('adds everything again to a new style', () => {
    const fake = fakeMap()
    const sources: MapSource[] = [{ id: 'a', data: collection('a'), layers: [fill('a-fill')] }]
    syncSources(fake.map, sources, newSynced(), new Map())
    // A new style drops what was added; MapSurface starts a new record for it.
    const fresh = fakeMap(['background'])
    syncSources(fresh.map, sources, newSynced(), new Map())
    expect(fresh.order()).toEqual(['background', 'a-fill'])
  })

  describe("a style source's layers", () => {
    const rivers = (): MapSource => ({ id: 'rivers:tiles', styleSource: 'tiles', layers: [{ id: 'waterway', type: 'line', 'source-layer': 'waterway', paint: { 'line-width': 1 } }] })

    it("are drawn from the style's own source, under the layers listed after them, with no source of their own", () => {
      const fake = fakeMap(['background', 'water'], ['tiles'])
      syncSources(fake.map, [rivers(), { id: 'a', data: collection('a'), layers: [fill('a-fill')] }], newSynced(), new Map())
      expect(fake.order()).toEqual(['background', 'water', 'waterway', 'a-fill'])
      expect(fake.calls).not.toContain('addSource rivers:tiles')
    })

    it('come under the layers already there when listed before them', () => {
      const fake = fakeMap(['background'], ['tiles'])
      const a: MapSource = { id: 'a', data: collection('a'), layers: [fill('a-fill')] }
      const synced = newSynced()
      syncSources(fake.map, [a], synced, new Map())
      syncSources(fake.map, [rivers(), a], synced, new Map())
      expect(fake.order()).toEqual(['background', 'waterway', 'a-fill'])
    })

    it('go when no longer listed, and the source stays', () => {
      const fake = fakeMap(['background'], ['tiles'])
      const synced = newSynced()
      syncSources(fake.map, [rivers()], synced, new Map())
      syncSources(fake.map, [], synced, new Map())
      expect(fake.order()).toEqual(['background'])
      expect(fake.sources.has('tiles')).toBe(true)
      expect(fake.calls).not.toContain('removeSource tiles')
    })

    it('are left out of a style without that source, and the rest still drawn in order', () => {
      const fake = fakeMap(['background'])
      syncSources(fake.map, [rivers(), { id: 'a', data: collection('a'), layers: [fill('a-fill'), line('a-line')] }], newSynced(), new Map())
      expect(fake.order()).toEqual(['background', 'a-fill', 'a-line'])
    })
  })
})
