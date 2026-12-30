import 'maplibre-gl/dist/maplibre-gl.css'

import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { type ComponentRef, useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { type SharedValue, useAnimatedReaction, useSharedValue } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { mapLibrePadding, mapLibreZoom } from './geo/globe'
import type { MapCamera } from './geo/mercator'
import { GlobeHalo } from './GlobeHalo'
import { isAnimatedSource, type MapSurfaceProps } from './mapSources'
import { SpaceStars } from './SpaceStars'
import { newSynced, syncSources, type SyncTarget } from './syncSources'
import { useMapFlight } from './useMapFlight'

// maplibre-gl's worker, copied into the app's public/ folder on install (the copy-maplibre-worker command), under the
// app's base URL when it has one.
const WORKER_URL = `${process.env.EXPO_BASE_URL ?? ''}/maplibre-gl-worker.mjs`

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
export function MapSurface({ mapStyle, camera, startCamera, sources, width, height, onReady, flight, flying, onLanded, captureRef, space }: MapSurfaceProps) {
  const containerRef = useRef<ComponentRef<typeof View>>(null)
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
  // onReady, once for each style: the first `idle` after the sources are added to it, so they've been drawn too.
  const onReadyNow = useRef(onReady)
  useEffect(() => {
    onReadyNow.current = onReady
  }, [onReady])
  const readyAsked = useRef<MapLibreMap['style'] | null>(null)

  useEffect(() => {
    let cancelled = false
    let created: MapLibreMap | null = null
    Promise.all([import('maplibre-gl'), import('./readPMTiles.web')]).then(([maplibre, { readPMTiles }]) => {
      const container = containerRef.current as unknown as HTMLElement | null
      if (cancelled || !container) return
      maplibre.setWorkerUrl(WORKER_URL)
      maplibre.addProtocol('pmtiles', readPMTiles)
      const { mapStyle: style, view } = start.current
      // The globe is maplibre-gl's vertical perspective throughout: its 'globe' turns into Web Mercator from zoom 11 to
      // 12, which the camera math (globe.ts) doesn't follow. Its zoom isn't the camera's (mapLibreZoom), and its least
      // is lowered to let the camera's globe get small.
      const globe = view.projection === 'globe'
      created = new maplibre.Map({ container, style, center: view.center, zoom: mapLibreZoom(view), minZoom: globe ? -4 : 0, interactive: false, attributionControl: false })
      created.setPadding(mapLibrePadding(view))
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
    if (readyAsked.current === map.style) return
    readyAsked.current = map.style
    map.once('idle', () => onReadyNow.current?.())
  }, [map, styleLoads, sources, latest])

  // The camera the app sets, jumped to as it changes, except while the map flies itself (`flight`). The jumps go
  // through the page's thread (scheduleOnRN), so one queued before a flight began would cancel it if it ran after: each
  // carries the id of the latest flight when it was queued, and a jump from before the latest flight is dropped (How
  // Big?, 2026-12-02: a roll sometimes left the map near the old pair).
  const noFlight = useSharedValue(false)
  const isFlying = flying ?? noFlight
  const epoch = useSharedValue(0)
  const flown = useRef(0)
  // Where the map was last sent, for how long a flight from there takes.
  const lastView = useRef(startCamera)
  const moveCamera = (view: MapCamera, at: number) => {
    if (at < flown.current) return
    lastView.current = view
    map?.jumpTo({ center: view.center, zoom: mapLibreZoom(view), padding: mapLibrePadding(view) })
  }

  useAnimatedReaction(
    () => camera.value,
    (view) => {
      if (!isFlying.value) scheduleOnRN(moveCamera, view, epoch.value)
    },
    [map, camera]
  )

  // A gesture taking the map from a flight sets `flying` false: the map jumps to where the camera is then.
  useAnimatedReaction(
    () => isFlying.value,
    (inFlight, was) => {
      if (was && !inFlight) scheduleOnRN(moveCamera, camera.value, epoch.value)
    },
    [map, camera]
  )

  useMapFlight({
    flight: flight ?? null,
    ready: map !== null,
    width,
    from: () => lastView.current,
    fly: (to, ms, id) => {
      isFlying.set(true)
      flown.current = id
      epoch.set(id)
      lastView.current = to
      map?.flyTo({ center: to.center, zoom: mapLibreZoom(to), padding: mapLibrePadding(to), duration: ms })
    },
    settle: (to) => {
      lastView.current = to
      map?.jumpTo({ center: to.center, zoom: mapLibreZoom(to), padding: mapLibrePadding(to) })
    },
    onLanded: (id) => {
      isFlying.set(false)
      onLanded?.(id)
    }
  })

  useEffect(() => {
    if (!flight) isFlying.set(false)
  }, [flight, isFlying])

  // The image of the map: the canvas is read in the frame it's drawn, since WebGL clears it after.
  useEffect(() => {
    if (!map || !captureRef) return
    captureRef.current = () =>
      new Promise((resolve) => {
        map.once('render', () => resolve(map.getCanvas().toDataURL('image/png')))
        map.triggerRepaint()
      })
    return () => {
      captureRef.current = null
    }
  }, [map, captureRef])

  useEffect(() => {
    map?.resize()
  }, [map, width, height])

  // maplibre-gl's stylesheet makes its container `position: relative`, which beats absoluteFill, so the container is
  // sized outright inside a wrapper that fills its parent.
  return (
    <View style={StyleSheet.absoluteFill}>
      {startCamera.projection === 'globe' && space?.stars ? <SpaceStars width={width} height={height} shown={space.haloShown} /> : null}
      {startCamera.projection === 'globe' && space?.halo ? <GlobeHalo camera={camera} width={width} height={height} color={space.halo} shown={space.haloShown} flying={isFlying} strength={space.haloStrength} /> : null}
      <View ref={containerRef} style={{ width, height }} />
      {sources.filter(isAnimatedSource).map((source) => (
        <AnimatedSource key={source.id} map={map} id={source.id} animatedData={source.animatedData} latest={latest} />
      ))}
    </View>
  )
}
