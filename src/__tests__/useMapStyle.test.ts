import type { StyleSpecification } from '@maplibre/maplibre-react-native'
import { act, createElement } from 'react'
import { createRoot } from 'test-renderer'

import { fallbackStyle, STYLE_WAIT_MS, useMapStyle } from '../useMapStyle'

// React's act() warns unless the environment says it's a test.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// useMapStyle rendered in a component of its own, with what it returned last.
async function renderStyle(dark: boolean, color: string) {
  const result: { current: StyleSpecification | null | undefined } = { current: undefined }
  function Probe() {
    result.current = useMapStyle(dark, color)
    return null
  }
  const root = createRoot()
  await act(async () => root.render(createElement(Probe)))
  return { result, unmount: () => act(async () => root.unmount()) }
}

// The hook keeps each style it fetched for the session, and forgets a failure, so the tests run in order: the light
// style is fetched once and kept, the dark one fails until the last test (HowBig's useMapStyle tests).
describe('useMapStyle', () => {
  const PANEL = '#f3f3f3'
  const real: StyleSpecification = { version: 8, sources: {}, layers: [{ id: 'background', type: 'background' }] }
  const realFetch = globalThis.fetch

  // The next fetch, settled by the test.
  function stubFetch() {
    const fetching = { resolve: (_style: StyleSpecification) => {}, reject: (_error: Error) => {} }
    globalThis.fetch = jest.fn(
      () =>
        new Promise<Response>((resolve, reject) => {
          fetching.resolve = (fetched) => resolve({ ok: true, status: 200, json: async () => fetched } as Response)
          fetching.reject = reject
        })
    ) as typeof fetch
    return fetching
  }

  // The hook's own wait among React's timers: the one set for STYLE_WAIT_MS.
  function watchWait() {
    const set = jest.spyOn(globalThis, 'setTimeout')
    const cleared = jest.spyOn(globalThis, 'clearTimeout')
    const waitId = () => set.mock.results[set.mock.calls.findIndex(([, ms]) => ms === STYLE_WAIT_MS)]?.value
    return { waitId, isCleared: () => waitId() !== undefined && cleared.mock.calls.some(([id]) => id === waitId()) }
  }

  beforeEach(() => jest.useFakeTimers())
  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
    globalThis.fetch = realFetch
  })

  it('draws on the blank style once the wait is over, and the real style replaces it when it comes', async () => {
    const fetching = stubFetch()
    const { result } = await renderStyle(false, PANEL)
    expect(result.current).toBeNull()
    await act(async () => jest.advanceTimersByTime(STYLE_WAIT_MS - 1))
    expect(result.current).toBeNull()
    await act(async () => jest.advanceTimersByTime(1))
    expect(result.current).toEqual(fallbackStyle(PANEL))
    await act(async () => fetching.resolve(real))
    expect(result.current).toBe(real)
  })

  it('fetches each style once a session', async () => {
    globalThis.fetch = jest.fn() as typeof fetch
    const { result } = await renderStyle(false, PANEL)
    expect(result.current).toBe(real)
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('keeps the same blank style when a slow fetch then fails, so the map is not redrawn', async () => {
    const fetching = stubFetch()
    const { result } = await renderStyle(true, PANEL)
    await act(async () => jest.advanceTimersByTime(STYLE_WAIT_MS))
    const blank = result.current
    expect(blank).toEqual(fallbackStyle(PANEL))
    await act(async () => fetching.reject(new Error('TLS error')))
    expect(result.current).toBe(blank)
  })

  it('draws on the blank style at once when the fetch fails quickly, and leaves no timer', async () => {
    const fetching = stubFetch()
    const wait = watchWait()
    const { result } = await renderStyle(true, PANEL)
    expect(wait.isCleared()).toBe(false)
    await act(async () => fetching.reject(new Error('offline')))
    expect(result.current).toEqual(fallbackStyle(PANEL))
    expect(wait.isCleared()).toBe(true)
  })

  it('treats a style the server refuses as a failure', async () => {
    globalThis.fetch = jest.fn(async () => ({ ok: false, status: 503 }) as Response) as typeof fetch
    const { result } = await renderStyle(true, PANEL)
    await act(async () => {})
    expect(result.current).toEqual(fallbackStyle(PANEL))
  })

  it('leaves no timer once the map is gone', async () => {
    const fetching = stubFetch()
    const wait = watchWait()
    const { result, unmount } = await renderStyle(true, PANEL)
    expect(result.current).toBeNull()
    expect(wait.waitId()).toBeDefined()
    expect(wait.isCleared()).toBe(false)
    await unmount()
    expect(wait.isCleared()).toBe(true)
    // Settled, so the next test fetches the dark style afresh.
    await act(async () => fetching.reject(new Error('gone')))
  })

  it('leaves no timer once the style is in, and the wait running out changes nothing', async () => {
    const fetching = stubFetch()
    const wait = watchWait()
    const { result } = await renderStyle(true, PANEL)
    await act(async () => fetching.resolve(real))
    expect(result.current).toBe(real)
    expect(wait.isCleared()).toBe(true)
    await act(async () => jest.advanceTimersByTime(STYLE_WAIT_MS))
    expect(result.current).toBe(real)
  })
})
