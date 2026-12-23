import { Asset } from 'expo-asset'
import { Directory, File, Paths } from 'expo-file-system'
import { useEffect, useState } from 'react'
import { Platform } from 'react-native'

import { seaFloorUrl } from './seaFloor'

// The file comes with the app (scripts/build-sea-floor.py): .db is an ending Metro and Jest already take as an asset.
const FILE = require('../assets/sea-floor.db') as number

// Where MapLibre reads the sea floor from, once found: the same for as long as the app runs.
let found: string | null | undefined

// Android's copy of the file in the app's own files. expo-asset copies a file that's inside the app to its cache, which
// Android may empty at any time, with the app running too, and MapLibre opens the file again for every new style: with it
// gone, going from Muted back to Vivid left the sea plain and its coasts in squares (the emulator, 2026-12-23). It's
// moved to its name once it's whole, so a copy cut short is never taken for the file, and an older version's goes.
async function keptFile(asset: Asset): Promise<string> {
  const folder = new Directory(Paths.document, 'tastic-map')
  const name = `sea-floor-${asset.hash}.db`
  const file = new File(folder, name)
  if (file.exists) return file.uri
  await asset.downloadAsync()
  const copy = asset.localUri!
  try {
    if (folder.exists) folder.delete()
    folder.create({ intermediates: true })
    const part = new File(folder, 'part')
    await new File(copy).copy(part)
    part.rename(name)
    return file.uri
  } catch {
    // No room for it, say: the cache's copy does while it lasts.
    return copy
  }
}

// The file itself, somewhere MapLibre can open it: on iOS it's already a file in the app, and on both one that came with
// an update is a file of the update's.
export async function findSeaFloor(): Promise<string | null> {
  try {
    const asset = Asset.fromModule(FILE)
    if (asset.localUri) return seaFloorUrl(asset.localUri)
    if (Platform.OS === 'android') return seaFloorUrl(await keptFile(asset))
    await asset.downloadAsync()
    return asset.localUri ? seaFloorUrl(asset.localUri) : null
  } catch {
    return null
  }
}

// The sea floor for groundStyle: undefined while it's being found (a moment, the first time), and null if it can't be read,
// when the sea is plain. Wait for it before making a style, so the map isn't styled twice.
export function useSeaFloor(): string | null | undefined {
  const [url, setUrl] = useState(found)
  useEffect(() => {
    if (found !== undefined) return
    let gone = false
    findSeaFloor().then((at) => {
      found = at
      if (!gone) setUrl(at)
    })
    return () => {
      gone = true
    }
  }, [])
  return url
}
