// A source's data as the text the phones' MapLibre takes, made once for each data object whichever source or map it's
// drawn on (the same places lit on one screen and outlined on the next). The World (165,000 points, 3 MB) takes a
// budget Android phone a quarter of a second of its JavaScript thread (2026-12-21).
const texts = new WeakMap<GeoJSON.FeatureCollection, string>()
const making = new WeakMap<GeoJSON.FeatureCollection, string[]>()

// Makes about `characters` more of a data object's text, a feature at the least. True once it's all made.
export function stepText(data: GeoJSON.FeatureCollection, characters: number): boolean {
  if (texts.has(data)) return true
  const { features, ...rest } = data
  let parts = making.get(data)
  if (!parts) making.set(data, (parts = []))
  for (let made = 0; parts.length < features.length && made < characters;) {
    const text = JSON.stringify(features[parts.length])
    parts.push(text)
    made += text.length
  }
  if (parts.length < features.length) return false
  texts.set(data, `${JSON.stringify(rest).slice(0, -1)},"features":[${parts.join(',')}]}`)
  making.delete(data)
  return true
}

export function textOf(data: GeoJSON.FeatureCollection): string {
  stepText(data, Infinity)
  return texts.get(data) as string
}
