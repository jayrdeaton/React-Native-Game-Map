import { Camera, type CameraEasing, type CameraProps, type CameraRef, GeoJSONSource, Layer, Map, type MapRef } from '@maplibre/maplibre-react-native'
import { type ComponentProps, Fragment, type Ref, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import Animated, { type SharedValue, useAnimatedProps, useAnimatedReaction, useSharedValue } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { textOf } from './dataText'
import { mapLibrePadding, mapLibreZoom } from './geo/globe'
import type { MapCamera } from './geo/mercator'
import { starNumbers } from './geo/stars'
import { GlobeHalo } from './GlobeHalo'
import { isAnimatedSource, isStyleSource, type MapLayer, type MapSource, type MapSurfaceProps, NO_FEATURES } from './mapSources'
import { SpaceStars } from './SpaceStars'
import { placeStyleLayers } from './styleLayers'
import { useMapFlight } from './useMapFlight'

// MapLibre's GeoJSONSource hands Reanimated its native view (getAnimatableRef), so an animated source's data is set
// straight from the UI thread on every frame it changes, without going through React (HowBig's MapSurface).
const AnimatedGeoJSONSource = Animated.createAnimatedComponent(GeoJSONSource)

// The camera the same way: its native view takes the camera as a prop (`stop`), set from the UI thread on every frame
// the camera moves, so a flight or a pan never waits on the JavaScript thread (busy building a screen, a flight's
// frames came through all at once at its end, as one jump). Needs maplibre-react-native's Camera to hand Reanimated
// its native view (getAnimatableRef), as its GeoJSONSource does.
type Stop = { center: [number, number]; zoom: number; padding: { top: number; bottom: number; left: number; right: number }; duration: number; easing?: CameraEasing }

// The native camera's stop for a camera: a jump (`duration` 0), or MapLibre's own flight there over `duration`.
function stopOf(view: MapCamera, duration: number, easing?: CameraEasing): Stop {
  'worklet'
  const padding = mapLibrePadding(view)
  return {
    center: view.center,
    zoom: mapLibreZoom(view),
    padding: { top: Math.round(padding.top), bottom: Math.round(padding.bottom), left: Math.round(padding.left), right: Math.round(padding.right) },
    duration,
    easing
  }
}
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
// How far out a globe may go on iOS, as on the web (MapSurface.web.tsx).
const GLOBE_MIN_ZOOM = -4
// Over a globe on Android, too faint to see. The map draws on a surface behind the app's window there, and Android leaves
// out any part of the window it takes to be empty: with nothing over the map, the whole window can go for a moment as
// another screen leaves (AtlasTastic's flat boards, whose own cover this is, on a Stylo 6, 2026-12-22). The stars used to be
// over the map and kept it whole.
const COVER = 'rgba(0, 0, 0, 0.012)'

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

// The style sources' layers, drawn straight on the map from the style's own sources (styleLayers.ts has where each goes).
function styleLayerElements(sources: readonly MapSource[], mapStyle: MapSurfaceProps['mapStyle']) {
  return placeStyleLayers(sources, mapStyle).map((layer) => <Layer key={layer.id} {...(layer as LayerProps)} />)
}

// MapLibre's source hands its native view the data as text, and made that text again on every render: for AtlasTastic's
// World (370,000 points, 10 MB) a second of a budget Android phone's JavaScript thread each time, once for every piece
// placed (2026-12-21). So the text is made here once for each data object, whichever source or map it's drawn on (the
// same places lit on one screen and outlined on the next), and with the layers' elements kept too, a source whose data
// and layers haven't changed isn't rendered at all (GeoJSONSource is a memo).
function DataSource({ id, tolerance, layers, data }: { id: string; tolerance?: number; layers: readonly MapLayer[]; data: GeoJSON.FeatureCollection }) {
  const children = useMemo(() => layerElements(layers), [layers])
  return (
    <GeoJSONSource id={id} data={textOf(data)} tolerance={tolerance}>
      {children}
    </GeoJSONSource>
  )
}

// The stars the native map paints under itself on Android (`spaceStars`), once `shown` lets them be seen: they're on a surface
// of their own, which no opacity here fades, so the native view brings them in softly itself. Null with none.
function useSpaceStars(on: boolean, width: number, height: number, shown?: SharedValue<number>): number[] | null {
  const [seen, setSeen] = useState(!shown)
  useAnimatedReaction(
    () => on && (!shown || shown.value > 0),
    (now, before) => {
      if (on && now !== before) scheduleOnRN(setSeen, now)
    },
    [on, shown]
  )
  return useMemo(() => (on && seen ? starNumbers(width, height) : null), [on, seen, width, height])
}

function Source({ source }: { source: MapSource }) {
  if (isAnimatedSource(source)) return <AnimatedSource id={source.id} tolerance={source.tolerance} layers={source.layers} animatedData={source.animatedData} />
  if (isStyleSource(source)) return null
  return <DataSource id={source.id} tolerance={source.tolerance} layers={source.layers} data={source.data} />
}

// The map on iOS and Android, through MapLibre Native. Every gesture of the map's own is off: it jumps to the camera
// the app sets, or flies itself (`flight`). Its logo, attribution button, compass and scale bar are off too; the map's
// credit is the app's to show (OpenStreetMap's license asks for it).
export function MapSurface({ mapStyle, camera, startCamera, sources, width, height, onReady, flight, flying, onLanded, captureRef, space }: MapSurfaceProps) {
  // Only where the map starts: later moves go through the camera's animated props.
  const [start] = useState(startCamera)
  // onReady, once for each style: the map renders fully again after every change.
  const ready = useRef(false)
  const onFullyRendered = () => {
    if (ready.current) return
    ready.current = true
    onReady?.()
  }

  // The image of the map: MapLibre draws the map view, sources and all, into a temporary file.
  const mapRef = useRef<MapRef>(null)
  useEffect(() => {
    if (!captureRef) return
    captureRef.current = async () => {
      const uri = await mapRef.current?.createStaticMapImage({ output: 'file' })
      if (!uri) throw new Error('The map is not ready to capture')
      return uri
    }
    return () => {
      captureRef.current = null
    }
  }, [captureRef])

  // A globe camera (projection 'globe') draws the style on MapLibre Native's globe, in the same vertical perspective
  // the web's map uses (maplibre-gl's), so the camera math (globe.ts) holds on both. It needs a MapLibre Native that
  // has the globe: as of 2026-12-20 its pre-releases (2026.11.2-globe), picked by the app through
  // maplibre-react-native's config plugin. The projection is the style's, so it's set by the first camera, as the web
  // does.
  const globe = start.projection === 'globe'
  // As text, which its native view takes it as: handed an object, Map made the text again on every render, 19 ms of a budget
  // Android phone's JavaScript thread each time (ShiftingBorders, a render for each year it plays, 2026-12-28).
  const shownStyle = useMemo(() => JSON.stringify(globe ? { ...mapStyle, projection: { type: 'vertical-perspective' } } : mapStyle), [mapStyle, globe])

  // The map's own flights go through the same `stop` as the jumps, as MapLibre's flight there (easing 'fly'): while
  // one is under way the stop is the flight's, so if the camera's props are applied again mid-flight (Android applies
  // every prop it's handed, changed or not), the map flies on to the same place rather than jumping back. With no
  // flight the stop is a jump to the camera.
  const noFlight = useSharedValue(false)
  const isFlying = flying ?? noFlight
  // It starts as a jump to where the map starts, for a map made with a flight already waiting (its style came after the
  // pair): the camera's first animated props must have a `stop`, as Reanimated hands a settled value back as a plain prop
  // only if it was in those, and as a style if not. The camera then got a stop with no center and no padding, which put
  // How Big?'s globe 31 points low on some launches (iOS simulator, 2026-12-22). With no flight it's cleared below.
  const flightStop = useSharedValue<Stop | null>(stopOf(start, 0))
  // Where the map was last sent, for how long a flight from there takes: the camera itself already holds where a
  // flight lands by the time it starts.
  const shown = useSharedValue<MapCamera>(start)
  useAnimatedReaction(
    () => ({ view: camera.value, inFlight: isFlying.value }),
    ({ view, inFlight }) => {
      if (!inFlight) shown.set(view)
    }
  )

  useMapFlight({
    flight: flight ?? null,
    ready: true,
    width,
    from: () => shown.get(),
    fly: (to, ms) => {
      isFlying.set(true)
      flightStop.set(stopOf(to, ms, 'fly'))
    },
    settle: (to) => {
      shown.set(to)
    },
    onLanded: (id) => {
      isFlying.set(false)
      flightStop.set(null)
      onLanded?.(id)
    }
  })

  // With no flight the map is never flying, whoever set it last (a flight taken from it by a gesture).
  useEffect(() => {
    if (flight) return
    isFlying.set(false)
    flightStop.set(null)
  }, [flight, isFlying, flightStop])

  // The camera again, once a style has loaded. The projection comes with the style, and until then the map is Mercator,
  // which won't zoom out past the world's height or look past its top and bottom: a globe's camera set before that was
  // moved to fit, and as iOS applies only a stop that differs from the last, the globe stayed there, half as big again
  // and on the equator, until the camera next moved (AtlasTastic's launch, where the globe holds still under the splash:
  // 6 cold launches of 8 on the simulator, 2026-12-21). So the jump's length, which means nothing to a jump, goes from 0
  // to 1 or back with each style.
  const styles = useSharedValue(0)
  // The style the map has loaded, and how many it has: the style sources' layers are on the map only while it's the one
  // asked for, and are made again for each. maplibre-react-native on Android puts back only the GeoJSON sources after a
  // new style, with their layers, and one of these it still held, given another layer to go over, was added twice, which
  // threw and left the app blank (AtlasTastic's map from color to gray over a board, on a Stylo 6, 2026-12-22). iOS puts
  // every layer back itself.
  const [loaded, setLoaded] = useState({ style: mapStyle, count: 0 })
  const onStyleLoaded = () => {
    ready.current = false
    styles.set((styles.get() + 1) % 2)
    // The first style has them from the start.
    if (Platform.OS === 'android') setLoaded((was) => ({ style: mapStyle, count: was.count + 1 }))
  }
  const styleLayers = Platform.OS !== 'android' || loaded.style === mapStyle ? <Fragment key={Math.max(1, loaded.count)}>{styleLayerElements(sources, mapStyle)}</Fragment> : null

  const initialViewState = useMemo(() => ({ center: start.center, zoom: mapLibreZoom(start), padding: mapLibrePadding(start) }), [start])
  const cameraProps = useAnimatedProps(() => {
    if (isFlying.value) {
      // Before the flight's own stop is set (it starts once the JavaScript thread is idle), nothing: the map stays put.
      const stop = flightStop.value
      return stop ? { stop } : {}
    }
    return { stop: stopOf(camera.value, styles.value) }
  })
  // Made once: a render of the camera hands its native view the last stop again, which on Android is applied again.
  // A globe gets smaller than zoom 0 allows. iOS needs to be told it may; Android's map already goes there (the Stylo
  // drew AtlasTastic's World globe 145 points across, under zoom 0's 163) and refuses the setting with an error in the
  // log each time the camera is made (2026-12-21).
  const cameraElement = useMemo(() => <AnimatedCamera minZoom={globe && Platform.OS === 'ios' ? GLOBE_MIN_ZOOM : undefined} initialViewState={initialViewState} animatedProps={cameraProps} />, [globe, initialViewState, cameraProps])

  // Round a globe the map draws nothing. On iOS its view is clear there and the screen shows through. On Android its
  // surface lies under the window with a hole cut for it, black round a globe over whatever was behind it, so the native
  // map is given the space's color and stars to show there (`spaceColor` and `spaceStars`, this package's patch to
  // maplibre-react-native: README) and the halo goes over it. The stars went over it too until 2026-12-29, left out where the
  // globe was and faded out whenever it moved, so they came and went with every screen (Jay: "they should just stay"). Drawn in a view like any other instead (MapLibre's texture mode) it was clear too, but showed
  // a quarter fewer frames on a Stylo 6 (Home 45 a second for 57, the loadout's flights 34 for 44; 2026-12-21).
  const android = Platform.OS === 'android'
  const halo = globe && space?.halo ? <GlobeHalo camera={camera} width={width} height={height} color={space.halo} shown={space.haloShown} flying={isFlying} over={android} strength={space.haloStrength} /> : null
  const stars = !android && globe && space?.stars ? <SpaceStars width={width} height={height} shown={space.haloShown} /> : null
  const spaceStars = useSpaceStars(android && globe && Boolean(space?.stars), width, height, space?.haloShown)
  const spaceProps = android && globe && space ? { spaceColor: space.color, spaceStars } : null

  const map = (
    <Map ref={mapRef} {...spaceProps} style={StyleSheet.absoluteFill} mapStyle={shownStyle} onDidFinishLoadingStyle={onStyleLoaded} onDidFinishRenderingMapFully={onFullyRendered} attribution={false} logo={false} compass={false} scaleBar={false} dragPan={false} touchZoom={false} doubleTapZoom={false} doubleTapHoldZoom={false} touchRotate={false} touchPitch={false}>
      {cameraElement}
      {styleLayers}
      {sources
        .filter((source) => !isStyleSource(source))
        .map((source) => (
          <Source key={source.id} source={source} />
        ))}
    </Map>
  )
  return (
    <>
      {stars}
      {android ? null : halo}
      {map}
      {spaceProps ? <View style={[StyleSheet.absoluteFill, sheet.cover]} pointerEvents='none' /> : null}
      {android ? halo : null}
    </>
  )
}

const sheet = StyleSheet.create({
  cover: { backgroundColor: COVER }
})
