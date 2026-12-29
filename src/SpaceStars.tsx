import { memo, useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'

import { starLayers } from './geo/stars'

type Props = {
  width: number
  height: number
  shown?: SharedValue<number>
}

// Stars in the space round a globe (MapSpace's `stars`; AtlasTastic, Jay, 2026-12-21: yes to space behind the globe in
// light mode too). A field fixed to the screen, the same every time (geo/stars.ts), a few paths in all so it's drawn
// once and costs nothing after. MapSurface draws it under the map where the map is clear round a globe (iOS, the web).
// On Android nothing in the window shows through the map, so its native view paints the same stars itself (MapSurface.tsx).
export const SpaceStars = memo(function SpaceStars({ width, height, shown }: Props) {
  const layers = useMemo(() => starLayers(width, height), [width, height])
  const fade = useAnimatedStyle(() => ({ opacity: shown ? shown.value : 1 }))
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
