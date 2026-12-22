import { Platform } from 'react-native'

// The longest a start waits for the JavaScript thread on the phones.
export const IDLE_WAIT_MS = 1200

// Runs `start` once the JavaScript thread is idle, on the phones; on the web, at once. A screen being built commits to
// React again and again, and Reanimated holds its own updates to the map's camera while React commits
// (ReanimatedModuleProxy::performOperations), so a flight started with the screen came through as one jump at its end
// (AtlasTastic, on the iOS simulator, 2026-12-20). Returns a cancel.
export function whenIdle(start: () => void): () => void {
  if (Platform.OS === 'web' || typeof requestIdleCallback !== 'function') {
    start()
    return () => {}
  }
  const id = requestIdleCallback(start, { timeout: IDLE_WAIT_MS })
  return () => cancelIdleCallback(id)
}
