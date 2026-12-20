import { Camera, type CameraRef, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native'
import { type ComponentProps, useRef, useState } from 'react'
import { StyleSheet } from 'react-native'
import Animated, { type SharedValue, useAnimatedProps, useAnimatedReaction } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import type { MapCamera } from './geo/mercator'
import { isAnimatedSource, isStyleSource, type MapLayer, type MapSource, type MapSurfaceProps, NO_FEATURES } from './mapSources'

// MapLibre's GeoJSONSource hands Reanimated its native view (getAnimatableRef), so an animated source's data is set
// straight from the UI thread on every frame it changes, without going through React (HowBig's MapSurface).
const AnimatedGeoJSONSource = Animated.createAnimatedComponent(GeoJSONSource)

const NO_FEATURES_JSON = JSON.stringify(NO_FEATURES)

type LayerProps = ComponentProps<typeof Layer>

// A source's layers, as its direct children: MapLibre's source hands each child its id (cloneReactChildrenWithProps),
// so a component in between would get the id instead of the layer.
function layerElements(layers: readonly MapLayer[]) {
  return layers.map((layer) => <Layer key={layer.id} {...(layer as LayerProps)} />)
}

function AnimatedSource({ id, tolerance, layers, animatedData }: { id: string; tolerance?: number; layers: readonly MapLayer[]; animatedData: SharedValue<GeoJSON.FeatureCollection> }) {
  const animatedProps = useAnimatedProps(() => ({ data: JSON.stringify(animatedData.value) }))
  return (
    <AnimatedGeoJSONSource id={id} data={NO_FEATURES_JSON} tolerance={tolerance} animatedProps={animatedProps}>
      {layerElements(layers)}
    </AnimatedGeoJSONSource>
  )
}

// The style sources' layers, drawn straight on the map from the style's own sources, each just above the one before
// it, from the style's own last layer up: so in the order listed, over the style and under the app's GeoJSON layers,
// whenever one comes. Those whose source the style hasn't got are left out.
function styleLayerElements(sources: readonly MapSource[], mapStyle: MapSurfaceProps['mapStyle']) {
  let after = mapStyle.layers[mapStyle.layers.length - 1]?.id
  const elements = []
  for (const source of sources) {
    if (!isStyleSource(source) || !mapStyle.sources[source.styleSource]) continue
    for (const layer of source.layers) {
      elements.push(<Layer key={layer.id} {...({ ...layer, source: source.styleSource, afterId: after } as LayerProps)} />)
      after = layer.id
    }
  }
  return elements
}

function Source({ source }: { source: MapSource }) {
  if (isAnimatedSource(source)) return <AnimatedSource id={source.id} tolerance={source.tolerance} layers={source.layers} animatedData={source.animatedData} />
  if (isStyleSource(source)) return null
  return (
    <GeoJSONSource id={source.id} data={source.data} tolerance={source.tolerance}>
      {layerElements(source.layers)}
    </GeoJSONSource>
  )
}

// The map on iOS and Android, through MapLibre Native. Every gesture of the map's own is off: it jumps to the camera
// the app sets. Its logo, attribution button, compass and scale bar are off too; the map's credit is the app's to show
// (OpenStreetMap's license asks for it).
export function MapSurface({ mapStyle, camera, startCamera, sources, onReady }: MapSurfaceProps) {
  const cameraRef = useRef<CameraRef>(null)
  // Only where the map starts: later moves go through the camera reaction.
  const [start] = useState(startCamera)
  // onReady, once: the map renders fully again after every change.
  const ready = useRef(false)
  const onFullyRendered = () => {
    if (ready.current) return
    ready.current = true
    onReady?.()
  }

  const moveCamera = (view: MapCamera) => {
    cameraRef.current?.jumpTo({ center: view.center, zoom: view.zoom })
  }

  useAnimatedReaction(
    () => camera.value,
    (view, previous) => {
      if (previous !== null) scheduleOnRN(moveCamera, view)
    }
  )

  return (
    <Map style={StyleSheet.absoluteFill} mapStyle={mapStyle} onDidFinishRenderingMapFully={onFullyRendered} attribution={false} logo={false} compass={false} scaleBar={false} dragPan={false} touchZoom={false} doubleTapZoom={false} doubleTapHoldZoom={false} touchRotate={false} touchPitch={false}>
      <Camera ref={cameraRef} initialViewState={{ center: start.center, zoom: start.zoom }} />
      {styleLayerElements(sources, mapStyle)}
      {sources
        .filter((source) => !isStyleSource(source))
        .map((source) => (
          <Source key={source.id} source={source} />
        ))}
    </Map>
  )
}
