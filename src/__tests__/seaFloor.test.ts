import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { StyleSpecification } from '@maplibre/maplibre-react-native'
import { PMTiles, type Source, TileType } from 'pmtiles'

import { GROUNDS, groundStyle } from '../ground'
import { OPEN_SEA } from '../openSea'
import { POLE_CAP, POLE_ICE } from '../poleIce'
import { SEA_FLOOR, SEA_FLOOR_FADE_FROM_ZOOM, SEA_FLOOR_FADE_TO_ZOOM, seaFloorUrl } from '../seaFloor'
import { fallbackStyle } from '../useMapStyle'

const { vivid, muted } = GROUNDS
const url = seaFloorUrl('file:///app/sea-floor.db')
const fill = (id: string, sourceLayer: string) => ({ id, type: 'fill', source: 'openmaptiles', 'source-layer': sourceLayer, paint: { 'fill-color': '#222' } })
const style = {
  version: 8,
  sources: { openmaptiles: { type: 'vector', url: 'x' } },
  layers: [{ id: 'background', type: 'background', paint: {} }, fill('water', 'water'), fill('landcover_ice', 'landcover'), { id: 'waterway', type: 'line', source: 'openmaptiles', 'source-layer': 'waterway', paint: {} }]
} as unknown as StyleSpecification
const layerOf = (of: StyleSpecification, id: string) => of.layers.find((layer) => layer.id === id) as { paint?: Record<string, unknown>; layout?: Record<string, unknown>; source?: string } | undefined
const ids = (of: StyleSpecification) => of.layers.map((layer) => layer.id)

describe('the sea floor in a style', () => {
  it('goes over the water and the open sea, in the same place in both grounds', () => {
    const colored = groundStyle(style, vivid, url)
    expect(ids(colored)).toEqual(['background', 'landcover_ice', 'terrain-slot', POLE_ICE, 'water', OPEN_SEA, SEA_FLOOR, POLE_CAP, 'waterway'])
    expect(ids(groundStyle(style, muted, url))).toEqual(['background', 'terrain-slot', POLE_ICE, 'water', OPEN_SEA, SEA_FLOOR, POLE_CAP, 'landcover_ice', 'waterway'])
    expect(colored.sources[SEA_FLOOR]).toEqual({ type: 'raster', url: 'pmtiles://file:///app/sea-floor.db', tileSize: 512 })
  })

  it('is seen in Vivid and hidden in Muted, whose water stays its own', () => {
    expect(layerOf(groundStyle(style, vivid, url), SEA_FLOOR)?.layout).toEqual({ visibility: 'visible' })
    const quiet = groundStyle(style, muted, url)
    expect(layerOf(quiet, SEA_FLOOR)?.layout).toEqual({ visibility: 'none' })
    expect(layerOf(quiet, 'water')?.paint).toEqual({ 'fill-color': '#222' })
    expect(layerOf(quiet, OPEN_SEA)?.paint).toEqual({ 'fill-color': muted.water, 'fill-antialias': false })
  })

  it("fades into the sea's plain blue close in, its water going from the coast's blue to it over the same zooms", () => {
    const colored = groundStyle(style, vivid, url)
    const zooms = ['interpolate', ['linear'], ['zoom']]
    expect(layerOf(colored, SEA_FLOOR)?.paint).toMatchObject({ 'raster-opacity': [...zooms, SEA_FLOOR_FADE_FROM_ZOOM, 1, SEA_FLOOR_FADE_TO_ZOOM, 0] })
    expect(layerOf(colored, 'water')?.paint).toEqual({ 'fill-color': [...zooms, SEA_FLOOR_FADE_FROM_ZOOM, vivid.shallows, SEA_FLOOR_FADE_TO_ZOOM, vivid.water] })
    expect(layerOf(colored, 'waterway')?.paint).toEqual({ 'line-color': [...zooms, SEA_FLOOR_FADE_FROM_ZOOM, vivid.shallows, SEA_FLOOR_FADE_TO_ZOOM, vivid.water] })
    // The open sea, deep blue under it, is gone before the picture starts to be.
    const [, , , from, all, by, none] = layerOf(colored, OPEN_SEA)?.paint?.['fill-opacity'] as [string, string[], string[], number, number, number, number]
    expect([all, none]).toEqual([1, 0])
    expect(from).toBeLessThan(by)
    expect(by).toBeLessThanOrEqual(SEA_FLOOR_FADE_FROM_ZOOM)
  })

  it('leaves the sea plain and deep without its file, and offline', () => {
    for (const none of [undefined, null]) {
      const plain = groundStyle(style, vivid, none)
      expect(ids(plain)).not.toContain(SEA_FLOOR)
      expect(plain.sources[SEA_FLOOR]).toBeUndefined()
      expect(layerOf(plain, 'water')?.paint).toEqual({ 'fill-color': vivid.water })
    }
    const blank = fallbackStyle(vivid.land)
    expect(groundStyle(blank, vivid, url)).toBe(blank)
  })
})

describe('the sea floor file', () => {
  const bytes = readFileSync(join(__dirname, '../../assets/sea-floor.db'))
  const file: Source = { getKey: () => 'sea-floor', getBytes: async (at, length) => ({ data: new Uint8Array(bytes.subarray(at, at + length)).buffer as ArrayBuffer }) }
  const tiles = new PMTiles(file)

  it('is every tile of the world down to zoom 3, as pictures a phone reads, in under a megabyte and a half', async () => {
    expect(bytes.length).toBeLessThan(1_500_000)
    expect(await tiles.getHeader()).toMatchObject({ minZoom: 0, maxZoom: 3, tileType: TileType.Webp })
    for (let zoom = 0; zoom <= 3; zoom++) {
      for (let x = 0; x < 1 << zoom; x++) {
        for (let y = 0; y < 1 << zoom; y++) {
          const tile = await tiles.getZxy(zoom, x, y)
          const head = Buffer.from(tile!.data).subarray(0, 12)
          expect(head.toString('latin1', 0, 4) + head.toString('latin1', 8, 12)).toBe('RIFFWEBP')
        }
      }
    }
  })
})
