import { files } from './expo-file-system'

// The one asset useSeaFloor's test hands it, as expo-asset would: `localUri` where the app already has it as a file, else
// null until it's copied to the cache.
export const asset = {
  hash: 'one',
  localUri: null as string | null,
  copies: 0,
  async downloadAsync() {
    this.copies++
    this.localUri = `file:///app/cache/ExponentAsset-${this.hash}.db`
    files.set(this.localUri, `sea floor ${this.hash}`)
  }
}

export const Asset = { fromModule: () => asset }
