import { Camera, type CameraProps, type CameraRef, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native'
import { type ComponentProps, type Ref, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { StyleSheet } from 'react-native'
import Animated, { type SharedValue, useAnimatedProps } from 'react-native-reanimated'

import { mapLibrePadding, mapLibreZoom } from './geo/globe'
import { isAnimatedSource, isStyleSource, type MapLayer, type MapSource, type MapSurfaceProps, NO_FEATURES } from './mapSources'

// MapLibre's GeoJSONSource hands Reanimated its native view (getAnimatableRef), so an animated source's data is set
// straight from the UI thread on every frame it changes, without going through React (HowBig's MapSurface).
const AnimatedGeoJSONSource = Animated.createAnimatedComponent(GeoJSONSource)

// The camera the same way: its native view takes the camera as a prop (`stop`), set from the UI thread on every frame
// the camera moves, so a flight or a pan never waits on the JavaScript thread (busy building a screen, a flight's
// frames came through all at once at its end, as one jump). Needs maplibre-react-native's Camera to hand Reanimated
// its native view (getAnimatableRef), as its GeoJSONSource does.
type Stop = { center: [number, number]; zoom: number; padding: { top: number; bottom: number; left: number; right: number }; duration: number }
type StopCameraProps = Omit<CameraProps, 'ref'> & { stop?: Stop; ref?: Ref<{ getAnimatableRef: () => unknown }> }

// Camera takes the stop's fields as its own props and hands them to its native view as `stop`. Once the camera's
// animation settles Reanimated renders the component again with the last `stop` as a plain prop, which Camera would
// nest a level too deep (its native view then read no center or zoom, and no padding: the globe dropped behind the
// loadout's sheet), so this unpacks it.
function StopCamera({ stop, ref, ...props }: StopCameraProps) {
  const cameraRef = useRef<CameraRef & { getAnimatableRef?: () => unknown }>(null)
  useImperativeHandle(ref, () => ({ getAnimatableRef: () => cameraRef.current?.getAnimatableRef?.() ?? null }))
  return <Camera ref={cameraRef} {...props} {...stop} />
}

const AnimatedCamera = Animated.createAnimatedComponent(StopCamera)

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
  // Only where the map starts: later moves go through the camera's animated props.
  const [start] = useState(startCamera)
  // onReady, once: the map renders fully again after every change.
  const ready = useRef(false)
  const onFullyRendered = () => {
    if (ready.current) return
    ready.current = true
    onReady?.()
  }

  // A globe camera (projection 'globe') draws the style on MapLibre Native's globe, in the same vertical perspective
  // the web's map uses (maplibre-gl's), so the camera math (globe.ts) holds on both. It needs a MapLibre Native that
  // has the globe: as of 2026-12-20 its pre-releases (2026.11.2-globe), picked by the app through
  // maplibre-react-native's config plugin. The projection is the style's, so it's set by the first camera, as the web
  // does.
  const globe = start.projection === 'globe'
  const shownStyle = useMemo(() => (globe ? { ...mapStyle, projection: { type: 'vertical-perspective' } } : mapStyle), [mapStyle, globe])

  const initialViewState = useMemo(() => ({ center: start.center, zoom: mapLibreZoom(start), padding: mapLibrePadding(start) }), [start])
  const cameraProps = useAnimatedProps(() => {
    const view = camera.value
    const padding = mapLibrePadding(view)
    return {
      stop: {
        center: view.center,
        zoom: mapLibreZoom(view),
        padding: { top: Math.round(padding.top), bottom: Math.round(padding.bottom), left: Math.round(padding.left), right: Math.round(padding.right) },
        duration: 0
      }
    }
  })

  return (
    <Map style={StyleSheet.absoluteFill} mapStyle={shownStyle as MapSurfaceProps['mapStyle']} onDidFinishRenderingMapFully={onFullyRendered} attribution={false} logo={false} compass={false} scaleBar={false} dragPan={false} touchZoom={false} doubleTapZoom={false} doubleTapHoldZoom={false} touchRotate={false} touchPitch={false}>
      <AnimatedCamera minZoom={globe ? -4 : undefined} initialViewState={initialViewState} animatedProps={cameraProps} />
      {styleLayerElements(sources, mapStyle)}
      {sources
        .filter((source) => !isStyleSource(source))
        .map((source) => (
          <Source key={source.id} source={source} />
        ))}
    </Map>
  )
}
