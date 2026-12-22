import { useId, useMemo } from 'react'
import { StyleSheet } from 'react-native'
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg'

import { HALO_REACH, HALO_RING_STOPS, haloBox } from './geo/halo'
import type { MapCamera } from './geo/mercator'
import { starLayers } from './geo/stars'
import type { MapSpace } from './mapSources'

type Props = {
  // The map's camera as the image was made, and the map's size in points.
  camera: MapCamera
  width: number
  height: number
  space: MapSpace
}

// The stars and the halo round a globe, drawn still over an image of the map (a MapCapture): MapSurface draws them
// beside the map, not in it, so an image has none. Lay it over the image at the map's own size, with `space.color`
// behind both: where the map draws nothing an image is clear on some platforms and black on others, and this is the same
// over either. Clear over the globe itself. Nothing on a flat map, or once the globe covers the screen.
export function SpaceStill({ camera, width, height, space }: Props) {
  const gradient = `space-still-${useId().replace(/[^\w-]/g, '')}`
  const box = camera.projection === 'globe' ? haloBox(camera, width, height) : null
  const { x, y, size } = box ?? { x: 0, y: 0, size: 0 }
  const stars = useMemo(() => (space.stars && size > 0 ? starLayers(width, height, { x, y, r: size / 2 / (1 + HALO_REACH) }) : []), [space.stars, width, height, x, y, size])
  if (!box) return null
  return (
    <Svg width={width} height={height} style={styles.still} pointerEvents='none'>
      {space.halo ? (
        <Defs>
          <RadialGradient id={gradient} cx={x} cy={y} r={size / 2} gradientUnits='userSpaceOnUse'>
            {HALO_RING_STOPS.map(([offset, opacity], index) => (
              <Stop key={index} offset={String(offset)} stopColor={space.halo} stopOpacity={Math.min(1, opacity * (space.haloStrength ?? 1))} />
            ))}
          </RadialGradient>
        </Defs>
      ) : null}
      {stars.map((layer) => (
        <Path key={layer.key} d={layer.d} fill={layer.color} fillOpacity={layer.opacity} />
      ))}
      {space.halo ? <Circle cx={x} cy={y} r={size / 2} fill={`url(#${gradient})`} /> : null}
    </Svg>
  )
}

const styles = StyleSheet.create({
  still: { left: 0, position: 'absolute', top: 0 }
})
