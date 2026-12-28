import { memo, useEffect, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { type SharedValue, useAnimatedReaction, useAnimatedStyle, useSharedValue } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { scheduleOnRN } from 'react-native-worklets'

import { HALO_REACH, type HaloBox } from './geo/halo'
import type { MapCamera } from './geo/mercator'
import { starLayers } from './geo/stars'
import { useRestingBox } from './GlobeHalo'

type Props = {
  camera: SharedValue<MapCamera>
  width: number
  height: number
  shown?: SharedValue<number>
  flying?: SharedValue<boolean>
  over?: boolean
}

// Stars in the space round a globe (MapSpace's `stars`; AtlasTastic, Jay, 2026-12-21: yes to space behind the globe in
// light mode too). A field fixed to the screen, the same every time (geo/stars.ts), a few paths in all so it's drawn
// once and costs nothing after. MapSurface draws it under the map where the map is clear round a globe (iOS, the web);
// on Android, where the map paints the space itself, over the map without the stars where the globe is, as it last
// rested, and faded out while it grows, shrinks or moves, as the halo is (useRestingBox).
//
// Those stars are left out rather than masked: Android draws a mask on the processor, one the size of the screen for each
// path, which froze the app for up to 4 seconds at launch and again whenever the globe came to rest (ShiftingBorders on a
// Stylo 6, 2026-12-27).
export const SpaceStars = memo(function SpaceStars({ camera, width, height, shown, flying, over = false }: Props) {
  const { held, rested } = useRestingBox(camera, width, height, over, flying)
  // The box the stars are drawn round, over the map: none till it's known, or once the globe covers the screen.
  const [box, setBox] = useState<HaloBox | null>(null)
  useAnimatedReaction(
    () => held.value,
    (now, before) => {
      if (over && now !== before) scheduleOnRN(setBox, now)
    },
    [over, held]
  )
  const layers = useMemo(() => {
    if (!over) return starLayers(width, height)
    // The globe's disc, the halo's box less its reach.
    return box ? starLayers(width, height, { x: box.x, y: box.y, r: box.size / 2 / (1 + HALO_REACH) }) : []
  }, [over, box, width, height])
  // Unseen until they've been drawn round the globe where it is now, or those of its last place would show on it.
  const drawn = useSharedValue<HaloBox | null>(null)
  useEffect(() => drawn.set(box), [box, drawn])
  const fade = useAnimatedStyle(() => {
    const [at, by] = [held.value, drawn.value]
    const isRound = at !== null && by !== null && at.x === by.x && at.y === by.y && at.size === by.size
    return { opacity: (shown ? shown.value : 1) * (over ? (isRound ? rested.value : 0) : 1) }
  })
  return (
    <View style={styles.fill} pointerEvents='none'>
      <Animated.View style={[styles.fill, fade]}>
        <Svg width={width} height={height}>
          {layers.map((layer) => (
            <Path key={layer.key} d={layer.d} fill={layer.color} fillOpacity={layer.opacity} />
          ))}
        </Svg>
      </Animated.View>
    </View>
  )
})

const styles = StyleSheet.create({
  fill: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 }
})
