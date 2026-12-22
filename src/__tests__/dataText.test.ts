import { stepText, textOf } from '../dataText'

const places = (count: number): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: Array.from({ length: count }, (_, i) => ({ type: 'Feature', properties: { name: `Place "${i}"` }, geometry: { type: 'Point', coordinates: [i, (i + 1) / 7] } }))
})

describe("a source's text", () => {
  it('is its JSON, made once', () => {
    for (const data of [places(0), places(3)]) {
      expect(JSON.parse(textOf(data))).toEqual(data)
      expect(textOf(data)).toBe(textOf(data))
    }
  })

  it('is the same got ready a part at a time', () => {
    const data = places(5)
    let calls = 1
    while (!stepText(data, 1)) calls++
    expect(calls).toBe(5)
    expect(stepText(data, 1)).toBe(true)
    expect(JSON.parse(textOf(data))).toEqual(data)
  })

  it('can be asked for halfway', () => {
    const data = places(5)
    stepText(data, 1)
    expect(JSON.parse(textOf(data))).toEqual(data)
  })
})
