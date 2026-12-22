import { act, createElement } from 'react'
import { createRoot } from 'test-renderer'

import { flightMs, type MapCamera } from '../geo/mercator'
import type { MapFlight } from '../mapSources'
import { useMapFlight } from '../useMapFlight'

// On the phones a flight starts once the JavaScript thread is idle; here, at once.
jest.mock('../whenIdle', () => ({ whenIdle: (start: () => void) => (start(), () => {}) }))

// React's act() warns unless the environment says it's a test.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const WIDTH = 400
const start: MapCamera = { center: [100, 15], zoom: 5 }
const texas: MapCamera = { center: [-99, 31], zoom: 5 }

type Props = { flight: MapFlight | null; ready: boolean }

// useMapFlight rendered in a component of its own, from `start` (How Big?'s useMapFlight tests).
async function renderFlight(initial: Props) {
  const fly = jest.fn()
  const settle = jest.fn()
  const onLanded = jest.fn()
  function Probe({ flight, ready }: Props) {
    useMapFlight({ flight, ready, width: WIDTH, from: () => start, fly, settle, onLanded })
    return null
  }
  const root = createRoot()
  await act(async () => root.render(createElement(Probe, initial)))
  const rerender = (props: Props) => act(async () => root.render(createElement(Probe, props)))
  return { fly, settle, onLanded, rerender }
}

describe('useMapFlight', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('flies the map, timed by how far it goes, and lands after that time', async () => {
    const { fly, settle, onLanded } = await renderFlight({ flight: { id: 1, to: texas }, ready: true })
    const ms = flightMs(start, texas, WIDTH)
    expect(fly).toHaveBeenCalledWith(texas, ms, 1)
    act(() => jest.advanceTimersByTime(ms - 1))
    expect(onLanded).not.toHaveBeenCalled()
    expect(settle).not.toHaveBeenCalled()
    act(() => jest.advanceTimersByTime(1))
    // Put exactly where it was going, in case something cut the flight short.
    expect(settle).toHaveBeenCalledWith(texas)
    expect(onLanded).toHaveBeenCalledWith(1)
  })

  it('keeps the landing time when the flight is retargeted mid-air', async () => {
    const { fly, settle, onLanded, rerender } = await renderFlight({ flight: { id: 1, to: texas }, ready: true })
    const ms = flightMs(start, texas, WIDTH)
    act(() => jest.advanceTimersByTime(200))
    const reframed: MapCamera = { center: [-99, 30.5], zoom: 5 }
    await rerender({ flight: { id: 1, to: reframed }, ready: true })
    expect(fly).toHaveBeenLastCalledWith(reframed, ms - 200, 1)
    act(() => jest.advanceTimersByTime(ms - 200))
    expect(settle).toHaveBeenCalledWith(reframed)
    expect(onLanded).toHaveBeenCalledTimes(1)
  })

  it('waits for the map, and stops when a gesture takes it from the flight', async () => {
    const { fly, settle, onLanded, rerender } = await renderFlight({ flight: { id: 1, to: texas }, ready: false })
    expect(fly).not.toHaveBeenCalled()
    await rerender({ flight: { id: 1, to: texas }, ready: true })
    expect(fly).toHaveBeenCalledTimes(1)
    await rerender({ flight: null, ready: true })
    act(() => jest.advanceTimersByTime(5000))
    expect(settle).not.toHaveBeenCalled()
    expect(onLanded).not.toHaveBeenCalled()
  })
})
