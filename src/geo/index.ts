// The geo math under the map, on its own entry (@tastic/map/geo) so code that can't load React Native can use it:
// nothing here imports react, react-native or MapLibre. The functions marked 'worklet' run on the UI thread too.
export { panCamera, type PinchBase, pinchBase, pinchCamera, zoomAround } from './camera'
export { GLOBE_FOV, globeCameraDistance, globeRadius, globeRimRadius, mapLibrePadding, mapLibreZoom, onNearSide, zoomForRim } from './globe'
export { HALO_REACH, HALO_RING_STOPS, HALO_STOPS, type HaloBox, haloBox } from './halo'
export { boundsCenter, clampCenterY, FLIGHT_MAX_MS, FLIGHT_MIN_MS, flightMs, latFromMercatorY, lonFromMercatorX, type MapCamera, type MapFrame, type MapPadding, type MapProjection, MAX_MERCATOR_LAT, MAX_ZOOM, type MercatorBounds, mercatorBounds, mercatorX, mercatorY, MIN_ZOOM, NO_PADDING, type ScreenOffset, TILE_SIZE } from './mercator'
export { boundsInView, fitCamera, lerpCamera, minZoomFor, pointsPerDegree, projectToScreen, unprojectFromScreen, worldCamera } from './projection'
export { distanceToEdges, inPolygons, inRing, projectPolygons } from './screen'
export { clampLatToMap, fitsOnMap, labelPoint, OVERLAY_LAT_LIMIT, placeLabel, placementMatrix, placeShape, type PreparedShape, prepareShape, scaleAbout, sphereCenter, toLonLat, toVector, unwrapGeometry, unwrapLon, type Vec3, wrapLon } from './sphere'
export { STAR_COLORS, type StarLayer, starLayers } from './stars'
export type { GeoPolygon, LonLat } from './types'
