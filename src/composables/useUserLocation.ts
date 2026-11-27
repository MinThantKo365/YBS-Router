import { onScopeDispose, ref } from 'vue'
import type { UserLocationStatus, UserPosition } from '@/types/ybs'

/**
 * Wraps the browser Geolocation API for the rider's own position.
 * Permission is only requested after an explicit user action.
 */
export function useUserLocation() {
  const status = ref<UserLocationStatus>('idle')
  const position = ref<UserPosition | null>(null)
  const supported =
    typeof navigator !== 'undefined' && 'geolocation' in navigator

  let watchId: number | null = null

  function clearWatch(): void {
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId)
      watchId = null
    }
  }

  function handleSuccess(result: GeolocationPosition): void {
    position.value = {
      lat: result.coords.latitude,
      lng: result.coords.longitude,
      accuracyMeters: Number.isFinite(result.coords.accuracy)
        ? result.coords.accuracy
        : null,
      timestamp: result.timestamp || Date.now(),
    }
    status.value = 'active'
  }

  function handleError(error: GeolocationPositionError): void {
    if (error.code === error.PERMISSION_DENIED) {
      clearWatch()
      status.value = 'denied'
      return
    }
    status.value = 'error'
  }

  function start(): void {
    if (!supported) {
      status.value = 'unavailable'
      return
    }
    if (watchId !== null) return

    status.value = 'requesting'
    try {
      watchId = navigator.geolocation.watchPosition(handleSuccess, handleError, {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000,
      })
    } catch {
      status.value = 'error'
    }
  }

  function stop(): void {
    clearWatch()
    position.value = null
    status.value = 'idle'
  }

  function toggle(): void {
    if (status.value === 'active' || watchId !== null) stop()
    else start()
  }

  onScopeDispose(clearWatch)

  return {
    status,
    position,
    supported,
    start,
    stop,
    toggle,
  }
}
