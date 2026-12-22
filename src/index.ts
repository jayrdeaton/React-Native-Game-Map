// @tastic/map: true-size maps on MapLibre, on iOS and Android (MapLibre Native) and the web (maplibre-gl).
export * from './geo'
export { type FeatureColor, featureColor, isAnimatedSource, isStyleSource, type MapCapture, type MapFlight, type MapLayer, type MapSource, type MapSpace, type MapSurfaceProps, NO_FEATURES, TILE_GRID } from './mapSources'
export { MapSurface } from './MapSurface'
export { readyMapData } from './readyMapData'
export { GLIDE_DECELERATION, GLIDE_MAX_SPEED, GLIDE_MIN_SPEED, useMapGlide } from './useMapGlide'
export { canDrawNames, fallbackStyle, lastLabelsStart, MAP_STYLE_URLS, STYLE_WAIT_MS, styleLayersOf, type StylePart, useMapStyle, withClearBorders, withLayerSlot, withoutBoundaries, withoutLabels, withoutRivers, withoutRoads } from './useMapStyle'
export { useWheel, type WheelHandler } from './useWheel'
export { IDLE_WAIT_MS, whenIdle } from './whenIdle'
