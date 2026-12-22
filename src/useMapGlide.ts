import { useMemo } from 'react'
import { cancelAnimation, type SharedValue, useAnimatedReaction, useSharedValue, withDecay } from 'react-native-reanimated'

import { panCamera } from './geo/camera'
import type { MapCamera } from './geo/mercator'

// How fast a pan must be let go of to glide on, and the fastest it glides from, in points a second.
export const GLIDE_MIN_SPEED = 120
export const GLIDE_MAX_SPEED = 6000
// How quickly a glide slows (Reanimated's withDecay: the share of its speed kept each millisecond), about as a map app's
// fling: a flick at 2,000 points a second carries on about 1,000 points over about two seconds.
export const GLIDE_DECELERATION = 0.998

// A pan of the map that glides to a stop once the finger lifts (AtlasTastic; Jay, 2026-12-20: "it shouldn't stop abruptly,
// it should glide to a stop", on the globe and the flat map alike). The pan goes on from where it was let go, at the
// finger's speed, slowing as withDecay does, through the same panCamera the drag used, so it carries on exactly as the
// drag was going: the globe turning, the flat map sliding. Any touch, pinch or flight stops it (`stop`).
export function useMapGlide(camera: SharedValue<MapCamera>) {
  const from = useSharedValue<MapCamera | null>(null)
  const height = useSharedValue(0)
  const x = useSharedValue(0)
  const y = useSharedValue(0)
  const gliding = useSharedValue(false)

  useAnimatedReaction(
    () => ({ dx: x.value, dy: y.value }),
    ({ dx, dy }) => {
      const start = from.value
      if (!gliding.value || !start) return
      camera.set(panCamera(start, dx, dy, height.value))
    }
  )

  return useMemo(() => {
    // Glides on from a pan of (`dx`, `dy`) points from the camera `start`, let go of at (`vx`, `vy`) points a second.
    const glide = (start: MapCamera, dx: number, dy: number, vx: number, vy: number, mapHeight: number) => {
      'worklet'
      const speed = Math.hypot(vx, vy)
      if (speed < GLIDE_MIN_SPEED) return
      const scale = speed > GLIDE_MAX_SPEED ? GLIDE_MAX_SPEED / speed : 1
      from.set(start)
      height.set(mapHeight)
      x.set(dx)
      y.set(dy)
      gliding.set(true)
      x.set(withDecay({ velocity: vx * scale, deceleration: GLIDE_DECELERATION }))
      y.set(withDecay({ velocity: vy * scale, deceleration: GLIDE_DECELERATION }))
    }

    const stop = () => {
      'worklet'
      if (!gliding.value) return
      gliding.set(false)
      cancelAnimation(x)
      cancelAnimation(y)
    }
    return { glide, stop }
  }, [from, height, x, y, gliding])
}
