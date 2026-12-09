import { type RefObject, useEffect, useRef } from 'react'
import type { View } from 'react-native'

import type { WheelHandler } from './useWheel'

// A line of a wheel that scrolls by lines, in pixels.
const PIXELS_PER_LINE = 16

// The scroll wheel and a trackpad's two-finger scroll over the view `ref` points at, handed to `wheel` with where the
// pointer is and whether Shift is down. The page doesn't scroll under it. A Shift-wheel comes in as a sideways scroll
// in some browsers, so either axis counts then (HowBig's useWheel).
export function useWheel(ref: RefObject<View | null>, wheel: WheelHandler) {
  // The handler may be made afresh each render; the listener calls the latest.
  const latest = useRef(wheel)
  useEffect(() => {
    latest.current = wheel
  })

  useEffect(() => {
    const element = ref.current as unknown as HTMLElement | null
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const lineHeight = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? PIXELS_PER_LINE : 1
      const delta = event.shiftKey && Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
      const bounds = element.getBoundingClientRect()
      latest.current(event.clientX - bounds.left, event.clientY - bounds.top, delta * lineHeight, event.shiftKey)
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [ref])
}
