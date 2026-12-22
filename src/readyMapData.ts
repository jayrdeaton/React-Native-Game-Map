import { Platform } from 'react-native'

import { stepText } from './dataText'

// Gets a source's data ready for a map that will be given it soon, a part of it each call (about `characters` of its
// text, a feature at the least), so a big one doesn't hold the app up as the map comes. True once it's all ready. The
// web's MapLibre takes the data as it is, so there it always is.
export function readyMapData(data: GeoJSON.FeatureCollection, characters = 50000): boolean {
  return Platform.OS === 'web' || stepText(data, characters)
}
