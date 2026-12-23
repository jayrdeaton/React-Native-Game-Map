import type { AddProtocolAction } from 'maplibre-gl'
import { PMTiles, Protocol, type Source } from 'pmtiles'

import { seaFloorUrl } from './seaFloor'

// The whole file at once: it's about a megabyte, and asking for it a piece at a time (as pmtiles does by itself) needs a
// server that answers for part of a file, which a dev server or a host that compresses its files may not.
class WholeFile implements Source {
  private bytes?: Promise<ArrayBuffer>

  constructor(private readonly at: string) {}

  getKey = () => this.at

  getBytes = async (offset: number, length: number) => {
    this.bytes ??= fetch(this.at).then((got) => {
      if (!got.ok) throw new Error(`${this.at}: ${got.status}`)
      return got.arrayBuffer()
    })
    try {
      return { data: (await this.bytes).slice(offset, offset + length) }
    } catch (error) {
      // Asked for again the next time the map wants a tile.
      this.bytes = undefined
      throw error
    }
  }
}

const protocol = new Protocol()

// maplibre-gl's reader for a `pmtiles://` url, which MapLibre Native has built in.
export const readPMTiles: AddProtocolAction = (request, abort) => {
  if (request.type === 'json') {
    const at = request.url.slice(seaFloorUrl('').length)
    if (!protocol.get(at)) protocol.add(new PMTiles(new WholeFile(at)))
  }
  return protocol.tile(request, abort)
}
