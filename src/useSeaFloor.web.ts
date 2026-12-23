import { Asset } from 'expo-asset'

import { seaFloorUrl } from './seaFloor'

const FILE = require('../assets/sea-floor.db') as number

// On the web the file is one of the page's own, fetched by readPMTiles.web.ts when the map asks for it.
export function useSeaFloor(): string | null | undefined {
  return seaFloorUrl(Asset.fromModule(FILE).uri)
}
