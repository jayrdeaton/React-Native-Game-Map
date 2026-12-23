import { asset } from '../__mocks__/expo-asset'
import { disk, files, folders } from '../__mocks__/expo-file-system'
import { Platform } from '../__mocks__/react-native'
import { findSeaFloor } from '../useSeaFloor'

const CACHED = 'file:///app/cache/ExponentAsset-one.db'
const KEPT = 'file:///app/files/tastic-map/sea-floor-one.db'

// A new start of the app: expo-asset has forgotten where its copy was.
const restart = () => {
  asset.localUri = null
}

describe('where MapLibre reads the sea floor from', () => {
  beforeEach(() => {
    Object.assign(asset, { hash: 'one', localUri: null, copies: 0 })
    files.clear()
    folders.clear()
    disk.full = false
    Platform.OS = 'android'
  })

  it("is a copy in the app's own files on Android, not the cache the system may empty", async () => {
    expect(await findSeaFloor()).toBe(`pmtiles://${KEPT}`)
    expect(files.get(KEPT)).toBe('sea floor one')
    expect([...files.keys()].filter((uri) => uri.endsWith('part'))).toEqual([])
  })

  it('is copied once, and there the next time with the cache emptied', async () => {
    await findSeaFloor()
    restart()
    files.delete(CACHED)
    expect(await findSeaFloor()).toBe(`pmtiles://${KEPT}`)
    expect(asset.copies).toBe(1)
  })

  it('takes the place of an older version, and of a copy that was cut short', async () => {
    await findSeaFloor()
    restart()
    asset.hash = 'two'
    files.set('file:///app/files/tastic-map/part', 'sea')
    expect(await findSeaFloor()).toBe('pmtiles://file:///app/files/tastic-map/sea-floor-two.db')
    expect([...files.keys()].filter((uri) => uri.startsWith('file:///app/files/'))).toEqual(['file:///app/files/tastic-map/sea-floor-two.db'])
  })

  it("is the cache's copy where there's no room for another", async () => {
    disk.full = true
    expect(await findSeaFloor()).toBe(`pmtiles://${CACHED}`)
  })

  it("is the file itself where the app has it as one: an update's, and the app's on iOS", async () => {
    asset.localUri = 'file:///app/files/.expo-internal/one.db'
    expect(await findSeaFloor()).toBe('pmtiles://file:///app/files/.expo-internal/one.db')
    restart()
    Platform.OS = 'ios'
    expect(await findSeaFloor()).toBe(`pmtiles://${CACHED}`)
    expect(folders.size).toBe(0)
  })
})
