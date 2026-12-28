import { memo, useId } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import Animated, { type SharedValue, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg'

import { HALO_RING_STOPS, HALO_STOPS, type HaloBox, haloBox } from './geo/halo'
import type { MapCamera } from './geo/mercator'

// A soft halo round the globe, drawn behind the map so it never tints what's drawn on it: it shows only in the space
// round the globe, and its inner edge, at the rim, outlines the globe where land meets that space (AtlasTastic; Jay,
// 2026-12-19, yes to it: with only the screen's background behind it, the globe read as a flat disk, and in light mode
// the Arctic's near-white land ran into the background). In the map's text color, it's a soft shade in light mode and
// a faint glow in dark. MapSurface draws it (`space`), under the map where the map is clear round a globe; on Android,
// where the map's surface cuts out whatever is under it in the window, over the map (`over`), clear inside the rim.

// How big the halo is painted, in points. It's painted once and only scaled and moved after that: with its box's own
// size changing, every frame of a zoom painted the whole gradient again, thousands of points across close in, which was
// 45% of the main thread through AtlasTastic's flights on the iOS simulator and 82% on a Stylo 6 (2026-12-21). A soft gradient with no edge
// of its own to blur scales up well.
const PAINTED_SIZE = 320

// Over the map, the halo fades out where it is as the globe grows, shrinks or moves on the screen, and back in round it
// once it has been still for a moment. The map draws on a thread of its own there, some frames behind (a quarter of a
// second as a budget phone first draws a loadout's layers), and a halo that kept up with the camera ran ahead of the
// globe, a ring of bare space between them (AtlasTastic on a Stylo 6, 2026-12-21). Turning the globe leaves it be.
const LEAVE_MS = 120
const STILL_MS = 250
const RETURN_MS = 250

type Props = {
  camera: SharedValue<MapCamera>
  width: number
  height: number
  color: string
  shown?: SharedValue<number>
  // True while the map flies on its own (MapSurface's `flying`).
  flying?: SharedValue<boolean>
  over?: boolean
  // Times the halo's opacity at every stop, 1 by default: a glow in a color of its own wants more (MapSpace's haloStrength).
  strength?: number
}

// Where something drawn over the map round the globe goes (`over`: the halo, and the space SpaceStars leaves for the globe): the
// globe's box as it last rested, and how much of it shows, faded out while the globe grows, shrinks or moves and back in
// once it has been still for a moment. Not over the map, it follows the camera every frame.
//
// Through a flight of the map's own (`flying`) nobody here knows where the globe is: MapLibre moves it, and `camera`
// already holds where it lands. So on every platform it fades out where the globe was as the flight starts, and in
// where it lands. It used to jump to the landing's size at once, a wide disc of glow round a globe still small (How
// Big?'s opening, from the whole globe to Greenland over Africa, 2026-12-22).
export function useRestingBox(camera: SharedValue<MapCamera>, width: number, height: number, over: boolean, flying?: SharedValue<boolean>) {
  const held = useSharedValue<HaloBox | null>(null)
  const started = useSharedValue(false)
  const moving = useSharedValue(false)
  const rested = useSharedValue(1)
  const still = useSharedValue(0)
  useAnimatedReaction(
    () => ({ box: haloBox(camera.value, width, height), inFlight: flying?.value ?? false }),
    ({ box, inFlight }, before) => {
      const last = before?.box
      const landed = !inFlight && before?.inFlight
      if (inFlight) {
        if (before?.inFlight) return
        started.set(true)
        moving.set(true)
        still.set(0)
        rested.set(held.value ? withTiming(0, { duration: LEAVE_MS }) : 0)
        return
      }
      if (!over) {
        held.set(box)
        if (landed) rested.set(withTiming(1, { duration: RETURN_MS }))
        return
      }
      // As the map is made the halo is there with it: nothing has moved yet.
      if (!started.value) {
        started.set(true)
        held.set(box)
        return
      }
      if (!landed && box?.x === last?.x && box?.y === last?.y && box?.size === last?.size) return
      if (!moving.value) {
        moving.set(true)
        // With none showing (the globe covered the screen) there's nothing to fade.
        rested.set(held.value ? withTiming(0, { duration: LEAVE_MS }) : 0)
      }
      still.set(0)
      still.set(
        withDelay(
          STILL_MS,
          withTiming(1, { duration: 1 }, (done) => {
            if (!done) return
            held.set(haloBox(camera.value, width, height))
            moving.set(false)
            rested.set(withTiming(1, { duration: RETURN_MS }))
          })
        )
      )
    },
    [camera, width, height, over, flying]
  )
  return { held, rested }
}

// A memo, as its gradient is slow to make and the map is rendered again for every change to its sources.
export const GlobeHalo = memo(function GlobeHalo({ camera, width, height, color, shown, flying, over = false, strength = 1 }: Props) {
  // An id of the gradient's own: two maps can be on the page at once.
  const gradient = `globe-halo-${useId().replace(/[^\w-]/g, '')}`
  const { held, rested } = useRestingBox(camera, width, height, over, flying)
  const place = useAnimatedStyle(() => {
    const box = over || flying?.value ? held.value : haloBox(camera.value, width, height)
    if (!box) return { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] }
    return { opacity: (shown ? shown.value : 1) * rested.value, transform: [{ translateX: box.x - PAINTED_SIZE / 2 }, { translateY: box.y - PAINTED_SIZE / 2 }, { scale: box.size / PAINTED_SIZE }] }
  })
  // The gradient in the halo's box, 100 across.
  return (
    <View style={styles.clip} pointerEvents='none'>
      <Animated.View style={[styles.halo, place]}>
        <Svg width={PAINTED_SIZE} height={PAINTED_SIZE} viewBox='0 0 100 100'>
          <Defs>
            <RadialGradient id={gradient} cx='50' cy='50' r='50' gradientUnits='userSpaceOnUse'>
              {(over ? HALO_RING_STOPS : HALO_STOPS).map(([offset, opacity], index) => (
                <Stop key={index} offset={String(offset)} stopColor={color} stopOpacity={Math.min(1, opacity * strength)} />
              ))}
            </RadialGradient>
          </Defs>
          <Circle cx='50' cy='50' r='50' fill={`url(#${gradient})`} />
        </Svg>
      </Animated.View>
    </View>
  )
})

const styles = StyleSheet.create({
  clip: { bottom: 0, left: 0, overflow: 'hidden', position: 'absolute', right: 0, top: 0 },
  // On the web, willChange keeps the painted halo as a picture the browser scales, rather than painting it afresh.
  halo: { height: PAINTED_SIZE, left: 0, position: 'absolute', top: 0, width: PAINTED_SIZE, ...(Platform.OS === 'web' ? { willChange: 'transform' } : null) }
})
