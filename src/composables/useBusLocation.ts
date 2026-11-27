import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import type {
  BusFix,
  BusTrackingMode,
  ProviderStatus,
  YbsRoute,
  YbsStop,
} from '@/types/ybs'
import {
  createConfiguredLiveProvider,
  createSimulatedBusProvider,
  hasLiveTrackingSource,
  type BusLocationProvider,
  type SimulatedBusProvider,
} from '@/services/locationService'
import {
  clamp,
  findStopsAlongRoute,
  nearestStopByDistance,
  projectPointOnPath,
} from '@/services/geoService'

/**
 * Tracks one bus for the selected route, regardless of where the position
 * comes from. The UI only ever reads a `BusFix`; it never assumes a stop
 * coordinate is a vehicle.
 */
export function useBusLocation(route: Ref<YbsRoute | null>) {
  const mode = ref<BusTrackingMode>('off')
  const providerStatus = ref<ProviderStatus>('idle')
  const fix = shallowRef<BusFix | null>(null)
  const error = ref<string | null>(null)
  const multiplier = ref(30)
  const paused = ref(false)
  const now = ref(Date.now())

  const liveAvailable = hasLiveTrackingSource()

  let provider: BusLocationProvider | null = null
  let unsubscribeFix: (() => void) | null = null
  let unsubscribeStatus: (() => void) | null = null
  let unsubscribeError: (() => void) | null = null

  function detach(): void {
    unsubscribeFix?.()
    unsubscribeStatus?.()
    unsubscribeError?.()
    unsubscribeFix = null
    unsubscribeStatus = null
    unsubscribeError = null
    provider?.disconnect()
    provider = null
    providerStatus.value = 'idle'
    paused.value = false
  }

  function attach(next: BusLocationProvider): void {
    unsubscribeFix = next.onFix((value) => {
      fix.value = value
    })
    unsubscribeStatus = next.onStatus((status) => {
      providerStatus.value = status
      if (mode.value === 'simulated') paused.value = status === 'paused'
    })
    unsubscribeError = next.onError((message) => {
      error.value = message
    })
  }

  function asSimulated(): SimulatedBusProvider | null {
    return provider && provider.source === 'simulated'
      ? (provider as SimulatedBusProvider)
      : null
  }

  function startSimulation(): void {
    const current = route.value
    if (!current) return

    detach()
    const simulated = createSimulatedBusProvider({
      path: current.path,
      multiplier: multiplier.value,
    })
    provider = simulated
    mode.value = 'simulated'
    providerStatus.value = 'connecting'
    error.value = null
    fix.value = null
    attach(simulated)
    simulated.connect()
  }

  function pauseSimulation(): void {
    asSimulated()?.pause()
  }

  function resumeSimulation(): void {
    asSimulated()?.resume()
  }

  function restartSimulation(): void {
    asSimulated()?.restart()
  }

  function setMultiplier(value: number): void {
    multiplier.value = value
    asSimulated()?.setMultiplier(value)
  }

  function connectLive(): void {
    detach()
    const live = createConfiguredLiveProvider()
    if (!live) {
      mode.value = 'off'
      error.value = 'No live GPS feed is configured for this build.'
      return
    }

    provider = live
    mode.value = 'live'
    fix.value = null
    error.value = null
    attach(live)
    live.connect()
  }

  function stopTracking(): void {
    detach()
    mode.value = 'off'
    fix.value = null
    error.value = null
  }

  const projection = computed(() => {
    const currentFix = fix.value
    const currentRoute = route.value
    if (!currentFix || !currentRoute || currentRoute.path.length < 2) return null
    return projectPointOnPath({ lat: currentFix.lat, lng: currentFix.lng }, currentRoute.path)
  })

  const nearestStop = computed<YbsStop | null>(() => {
    const currentFix = fix.value
    const currentRoute = route.value
    if (!currentFix || !currentRoute) return null

    if (projection.value) {
      const result = findStopsAlongRoute(currentRoute.stops, projection.value.distanceAlong)
      let nearest = result.nearest
      // When the bus is approaching a stop, "nearest" and "next" would both be
      // that stop. Show the stop it just left as nearest instead.
      if (nearest && result.next && nearest.seq === result.next.seq && result.next.seq > 1) {
        const previous = currentRoute.stops[result.next.seq - 2]
        if (previous) nearest = previous
      }
      return nearest
    }
    return nearestStopByDistance({ lat: currentFix.lat, lng: currentFix.lng }, currentRoute.stops)?.stop ?? null
  })

  const nextStop = computed<YbsStop | null>(() => {
    const currentRoute = route.value
    const currentProjection = projection.value
    if (!currentRoute || !currentProjection) return null
    return findStopsAlongRoute(currentRoute.stops, currentProjection.distanceAlong).next
  })

  const distanceToNextMeters = computed<number | null>(() => {
    const target = nextStop.value
    const currentProjection = projection.value
    if (!target || !currentProjection) return null
    return Math.max(0, target.distanceFromStart - currentProjection.distanceAlong)
  })

  const progress = computed(() => {
    const currentRoute = route.value
    const currentProjection = projection.value
    if (!currentRoute || !currentProjection || currentRoute.distanceMeters <= 0) return 0
    return clamp(currentProjection.distanceAlong / currentRoute.distanceMeters, 0, 1)
  })

  const offRouteMeters = computed(() => projection.value?.distanceFromPath ?? null)

  const isStale = computed(() => {
    const currentFix = fix.value
    return Boolean(
      currentFix && currentFix.source === 'live' && now.value - currentFix.timestamp > 45000,
    )
  })

  const atEnd = computed(() => mode.value === 'simulated' && progress.value >= 0.999)

  const lastUpdatedLabel = computed(() => fix.value?.timestamp ?? null)

  // Restart the feed when the rider switches to another route, and stop it if
  // the new route fails to load.
  watch(
    () => route.value?.id ?? null,
    (nextId, previousId) => {
      if (nextId === previousId) return
      if (!nextId) {
        if (mode.value !== 'off') stopTracking()
        return
      }
      if (mode.value === 'simulated') startSimulation()
      else if (mode.value === 'live') {
        fix.value = null
        connectLive()
      }
    },
  )

  const clockTimer = setInterval(() => {
    now.value = Date.now()
  }, 1000)

  onScopeDispose(() => {
    clearInterval(clockTimer)
    unsubscribeFix?.()
    unsubscribeStatus?.()
    unsubscribeError?.()
    provider?.disconnect()
    provider = null
  })

  return {
    mode,
    providerStatus,
    fix,
    error,
    multiplier,
    paused,
    now,
    lastUpdatedLabel,
    liveAvailable,
    nearestStop,
    nextStop,
    distanceToNextMeters,
    progress,
    offRouteMeters,
    isStale,
    atEnd,
    startSimulation,
    pauseSimulation,
    resumeSimulation,
    restartSimulation,
    stopTracking,
    setMultiplier,
    connectLive,
  }
}
