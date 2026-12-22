import { useEffect, useEffectEvent, useRef } from 'react'

import { flightMs, type MapCamera } from './geo/mercator'
import type { MapFlight } from './mapSources'
import { whenIdle } from './whenIdle'

// The least a flight retargeted mid-air is given to land.
const MIN_RETARGET_MS = 250

export type UseMapFlightOptions = {
  flight: MapFlight | null
  // Whether the map exists yet to fly (the web's arrives after the page does).
  ready: boolean
  width: number
  // Where the map is now, for how long the flight takes.
  from: () => MapCamera
  // Starts flight `id` flying the map to `to` over `ms`.
  fly: (to: MapCamera, ms: number, id: number) => void
  // Puts the map exactly at `to` when the flight's time is up: nothing if it got there, and if something cut the
  // flight short, the map still ends where it was going.
  settle: (to: MapCamera) => void
  onLanded: (id: number) => void
}

// Runs the map's own flights for MapSurface, on iOS, Android and the web (How Big?'s, from 2026-12-02): the map flies
// itself (MapLibre's flyTo) and lands after the time it's given, which is when `onLanded` is called (MapLibre Native's
// camera command resolves at once, not on landing). A new flight is timed by how far it goes (flightMs); one retargeted
// mid-air keeps its landing time. When the time is up the map is put exactly where the flight was going (`settle`):
// on the simulator a flight sometimes stopped short. On the phones a flight starts once the JavaScript thread is idle
// (whenIdle), so it isn't held back while a screen is built and then cut short by its own landing.
//
// Why the map flies itself: when the app moved the camera a frame at a time, MapLibre Native sometimes dropped tiles it
// had cancelled mid-flight, one after its response had arrived, and never asked for them again once the camera landed,
// so the map sat on coarse, overzoomed tiles. Its own flyTo is the path it's built for.
export function useMapFlight({ flight, ready, width, from, fly, settle, onLanded }: UseMapFlightOptions) {
  const landingRef = useRef<{ id: number; at: number } | null>(null)

  const start = useEffectEvent((next: MapFlight): number => {
    const now = Date.now()
    const ms = landingRef.current?.id === next.id ? Math.max(MIN_RETARGET_MS, landingRef.current.at - now) : flightMs(from(), next.to, width)
    landingRef.current = { id: next.id, at: now + ms }
    fly(next.to, ms, next.id)
    return ms
  })

  const land = useEffectEvent((landed: MapFlight) => {
    landingRef.current = null
    settle(landed.to)
    onLanded(landed.id)
  })

  useEffect(() => {
    if (!flight || !ready) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const cancel = whenIdle(() => {
      const ms = start(flight)
      timer = setTimeout(() => land(flight), ms)
    })
    return () => {
      cancel()
      clearTimeout(timer)
    }
  }, [flight, ready])
}
