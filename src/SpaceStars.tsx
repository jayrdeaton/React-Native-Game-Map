import { useId, useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { type SharedValue, useAnimatedProps, useAnimatedStyle } from 'react-native-reanimated'
import Svg, { Circle, Defs, Mask, Path, Rect } from 'react-native-svg'

import { HALO_REACH } from './geo/halo'
import type { MapCamera } from './geo/mercator'
import { starLayers } from './geo/stars'
import { useRestingBox } from './GlobeHalo'

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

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
// on Android, where the map paints the space itself, over the map with a hole where the globe is, which keeps to the
// globe as it last rested and fades the stars out while it grows, shrinks or moves, as the halo does (useRestingBox).
export function SpaceStars({ camera, width, height, shown, flying, over = false }: Props) {
  const layers = useMemo(() => starLayers(width, height), [width, height])
  const mask = `space-stars-${useId().replace(/[^\w-]/g, '')}`
  const { held, rested } = useRestingBox(camera, width, height, over, flying)
  // Over the map, none once the globe covers the screen (no box), or they'd be drawn over it.
  const fade = useAnimatedStyle(() => ({ opacity: (shown ? shown.value : 1) * (over ? (held.value ? rested.value : 0) : 1) }))
  // The globe's disc, the halo's box less its reach.
  const hole = useAnimatedProps(() => {
    const box = held.value
    return box ? { cx: box.x, cy: box.y, r: box.size / 2 / (1 + HALO_REACH) } : { cx: 0, cy: 0, r: 0 }
  })
  return (
    <View style={styles.fill} pointerEvents='none'>
      <Animated.View style={[styles.fill, fade]}>
        <Svg width={width} height={height}>
          {over ? (
            <Defs>
              <Mask id={mask} x='0' y='0' width={width} height={height} maskUnits='userSpaceOnUse'>
                <Rect x='0' y='0' width={width} height={height} fill='#ffffff' />
                <AnimatedCircle animatedProps={hole} fill='#000000' />
              </Mask>
            </Defs>
          ) : null}
          {layers.map((layer) => (
            <Path key={layer.key} d={layer.d} fill={layer.color} fillOpacity={layer.opacity} mask={over ? `url(#${mask})` : undefined} />
          ))}
        </Svg>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 }
})
