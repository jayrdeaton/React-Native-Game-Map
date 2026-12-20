import 'maplibre-gl/dist/maplibre-gl.css'

import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { type SharedValue, useAnimatedReaction } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { mapLibreZoom } from './geo/globe'
import type { MapCamera } from './geo/mercator'
import { isAnimatedSource, type MapSurfaceProps } from './mapSources'
import { newSynced, syncSources, type SyncTarget } from './syncSources'

// maplibre-gl's worker, copied into the app's public/ folder on install (the copy-maplibre-worker command), under the
// app's base URL when it has one.
const WORKER_URL = `${process.env.EXPO_BASE_URL ?? ''}/maplibre-gl-worker.mjs`

// MapLibre's padding for a camera's offset (MapCamera): padding moves the picture's middle by half its difference
// either way, so twice the offset on one side.
function paddingOf(view: MapCamera): { top: number; bottom: number; left: number; right: number } {
  const x = view.offset?.x ?? 0
  const y = view.offset?.y ?? 0
  return { top: Math.max(0, 2 * y), bottom: Math.max(0, -2 * y), left: Math.max(0, 2 * x), right: Math.max(0, -2 * x) }
}

type AnimatedProps = {
  map: MapLibreMap | null
  id: string
  animatedData: SharedValue<GeoJSON.FeatureCollection>
  latest: Map<string, GeoJSON.FeatureCollection>
}

// Follows one animated source: its newest data is kept for when the source is (re)added, and set on the map as it
// changes. On the web Reanimated's reactions run on the page's one thread anyway.
function AnimatedSource({ map, id, animatedData, latest }: AnimatedProps) {
  const show = (data: GeoJSON.FeatureCollection) => {
    latest.set(id, data)
    map?.getSource<GeoJSONSource>(id)?.setData(data)
  }

  useAnimatedReaction(
    () => animatedData.value,
    (data) => {
      scheduleOnRN(show, data)
    },
    // A new shared value (one map kept while what it draws changes hands) is followed from then on.
    [map, animatedData]
  )
  return null
}

// The map on the web, through maplibre-gl, which can't run in the server render, so it's imported once the page is
// in the browser. Its own interaction is off (`interactive: false`) and so is its attribution: it follows the camera
// the app sets. HowBig's MapSurface.web.tsx has the story of each part (the worker, the loaded style, the
// container's size).
export function MapSurface({ mapStyle, camera, startCamera, sources, width, height, onReady }: MapSurfaceProps) {
  const containerRef = useRef<View>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  // Sources and layers can only be added to a style that has loaded, and every new style drops them (the app's after
  // setStyle, and maplibre-gl's own, rebuilt from a snapshot after a lost WebGL context or a worker restart), so they
  // sync only while the map still has the style that last fired 'style.load'. Not isStyleLoaded(), which also waits
  // for tiles, so a skipped sync might never run again.
  const loadedStyle = useRef<MapLibreMap['style'] | null>(null)
  const [styleLoads, setStyleLoads] = useState(0)
  const synced = useRef(newSynced())
  // Each animated source's newest data, for adding it to a style: one Map for the map's life, written by AnimatedSource.
  const [latest] = useState(() => new Map<string, GeoJSON.FeatureCollection>())

  const start = useRef({ mapStyle, view: startCamera })
  // onReady, once: the first `idle` after the sources are first added, so they've been drawn too.
  const onReadyNow = useRef(onReady)
  useEffect(() => {
    onReadyNow.current = onReady
  }, [onReady])
  const readyAsked = useRef(false)

  useEffect(() => {
    let cancelled = false
    let created: MapLibreMap | null = null
    import('maplibre-gl').then((maplibre) => {
      const container = containerRef.current as unknown as HTMLElement | null
      if (cancelled || !container) return
      maplibre.setWorkerUrl(WORKER_URL)
      const { mapStyle: style, view } = start.current
      // The globe is maplibre-gl's vertical perspective throughout: its 'globe' turns into Web Mercator from zoom 11 to
      // 12, which the camera math (globe.ts) doesn't follow. Its zoom isn't the camera's (mapLibreZoom), and its least
      // is lowered to let the camera's globe get small.
      const globe = view.projection === 'globe'
      created = new maplibre.Map({ container, style, center: view.center, zoom: mapLibreZoom(view), minZoom: globe ? -4 : 0, interactive: false, attributionControl: false })
      created.setPadding(paddingOf(view))
      created.on('style.load', () => {
        // Every style loaded (the app's, and maplibre-gl's own rebuilds) starts in its own projection.
        if (globe) created?.setProjection({ type: 'vertical-perspective' })
        loadedStyle.current = created?.style ?? null
        synced.current = newSynced()
        setStyleLoads((count) => count + 1)
      })
      setMap(created)
    })
    return () => {
      cancelled = true
      created?.remove()
    }
  }, [])

  // A new style (light to dark) drops the sources' layers; they come back once it has loaded.
  const shownStyle = useRef(mapStyle)
  useEffect(() => {
    if (!map || shownStyle.current === mapStyle) return
    shownStyle.current = mapStyle
    map.setStyle(mapStyle, { diff: false })
  }, [map, mapStyle])

  useEffect(() => {
    if (!map?.style || map.style !== loadedStyle.current) return
    syncSources(map as unknown as SyncTarget, sources, synced.current, latest)
    if (readyAsked.current) return
    readyAsked.current = true
    map.once('idle', () => onReadyNow.current?.())
  }, [map, styleLoads, sources, latest])

  const moveCamera = (view: MapCamera) => {
    map?.jumpTo({ center: view.center, zoom: mapLibreZoom(view), padding: paddingOf(view) })
  }

  useAnimatedReaction(
    () => camera.value,
    (view) => {
      scheduleOnRN(moveCamera, view)
    },
    [map, camera]
  )

  useEffect(() => {
    map?.resize()
  }, [map, width, height])

  // maplibre-gl's stylesheet makes its container `position: relative`, which beats absoluteFill, so the container is
  // sized outright inside a wrapper that fills its parent.
  return (
    <View style={StyleSheet.absoluteFill}>
      <View ref={containerRef} style={{ width, height }} />
      {sources.filter(isAnimatedSource).map((source) => (
        <AnimatedSource key={source.id} map={map} id={source.id} animatedData={source.animatedData} latest={latest} />
      ))}
    </View>
  )
}
