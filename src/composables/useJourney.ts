import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import type {
  JourneyAlert,
  JourneyAlertLevel,
  JourneyDestination,
  JourneyOption,
  JourneyPhase,
  LatLngTuple,
  YbsRoute,
  YbsStop,
} from '@/types/ybs'
import { useLocale } from './useLocale'
import {
  createSimulatedBusProvider,
  type SimulatedBusProvider,
} from '@/services/locationService'
import { findJourneyOptions } from '@/services/journeyService'
import { loadRoute } from '@/services/ybsRouteService'
import {
  findStopsAlongRoute,
  projectPointOnPath,
} from '@/services/geoService'
import {
  playAlertSound,
  requestNotificationPermission,
  showNotification,
  vibrateAlert,
} from '@/services/alertService'
import { stopPrimaryName } from '@/utils/stopNames'

/**
 * Live journey tracking: GPS start point → tapped destination stop →
 * available YBS buses → a *simulated ride* along the chosen route segment.
 *
 * Deliberately independent from `useUserLocation` / `useBusLocation`:
 * the simulated passenger position lives only in `journeyPosition` and is
 * never merged with the real GPS fix.
 */

const SIM_MULTIPLIER = 30

interface JourneyStopsView {
  current: YbsStop | null
  next: YbsStop | null
  /** Stops still to pass, including the destination stop itself. */
  remaining: number
  /** Metres left along the ride to the destination. */
  distanceRemainingMeters: number | null
  /** 0..1 progress between boarding and destination. */
  progress: number
}

export function useJourney() {
  const { t, lang } = useLocale()

  const phase = ref<JourneyPhase>('idle')
  const destination = shallowRef<JourneyDestination | null>(null)
  /** True while the map waits for the user to tap a destination stop. */
  const selectingDestination = ref(false)
  const options = shallowRef<JourneyOption[]>([])
  const selectedOption = shallowRef<JourneyOption | null>(null)
  const optionsError = ref<string | null>(null)

  /** Simulated passenger position — NOT the GPS position. */
  const journeyPosition = shallowRef<{ lat: number; lng: number; heading: number } | null>(null)
  /** Route path highlighted during the ride (boarding → destination). */
  const journeyPath = shallowRef<LatLngTuple[] | null>(null)
  const stopsView = ref<JourneyStopsView | null>(null)
  const alert = shallowRef<JourneyAlert | null>(null)
  const multiplier = ref(SIM_MULTIPLIER)

  let provider: SimulatedBusProvider | null = null
  /** Route stops with distances rebased to the ride segment. */
  let segmentStops: YbsStop[] = []
  let segmentLength = 0
  /** Alert levels already fired for this ride, to prevent repeats. */
  const firedAlerts = new Set<JourneyAlertLevel>()
  let disposeFix: (() => void) | null = null

  const isActive = computed(
    () => phase.value === 'active' || phase.value === 'paused',
  )

  /* ---------- Destination selection ---------- */

  function beginDestinationSelection(): void {
    selectingDestination.value = true
  }

  function cancelDestinationSelection(): void {
    selectingDestination.value = false
  }

  function setDestination(stop: YbsStop, sourceRouteId: string): void {
    destination.value = { stop, sourceRouteId }
    selectingDestination.value = false
    // A new destination invalidates any previous options and ride.
    stopRide(false)
    options.value = []
    selectedOption.value = null
  }

  function clearDestination(): void {
    destination.value = null
    selectingDestination.value = false
    stopRide(false)
    options.value = []
    selectedOption.value = null
    optionsError.value = null
    phase.value = 'idle'
  }

  /* ---------- Bus search ---------- */

  async function searchOptions(
    userPosition: { lat: number; lng: number } | null = null,
  ): Promise<void> {
    const dest = destination.value
    if (!dest) return

    phase.value = 'planning'
    optionsError.value = null
    try {
      const found = await findJourneyOptions(dest.stop, userPosition)
      options.value = found
      if (phase.value === 'planning') {
        phase.value = 'options'
      }
    } catch (error) {
      options.value = []
      optionsError.value =
        error instanceof Error ? error.message : t('journey.optionsError')
      if (phase.value === 'planning') phase.value = 'error'
    }
  }

  /* ---------- Ride simulation ---------- */

  function buildSegment(option: JourneyOption, route: YbsRoute): boolean {
    const boardIndex = route.stops.findIndex(
      (stop) => stop.seq === option.boardingStop.seq,
    )
    const destIndex = route.stops.findIndex(
      (stop) => stop.seq === option.destinationStop.seq,
    )
    if (boardIndex < 0 || destIndex < 0 || destIndex <= boardIndex) return false

    const path = route.path.slice(boardIndex, destIndex + 1)
    if (path.length < 2) return false

    const offset = option.boardingStop.distanceFromStart
    segmentStops = route.stops
      .slice(boardIndex, destIndex + 1)
      .map((stop) => ({
        ...stop,
        distanceFromStart: stop.distanceFromStart - offset,
      }))
    segmentLength = Math.max(
      0,
      option.destinationStop.distanceFromStart - offset,
    )
    journeyPath.value = path
    return true
  }

  function computeStopsView(distanceAlong: number): JourneyStopsView {
    const result = findStopsAlongRoute(segmentStops, distanceAlong)
    const destSeq = segmentStops[segmentStops.length - 1]?.seq ?? -1
    let remaining = 0
    for (const stop of segmentStops) {
      if (stop.seq <= destSeq && stop.distanceFromStart > distanceAlong + 1) {
        remaining += 1
      }
    }
    return {
      current: result.nearest,
      next: result.next,
      remaining: Math.max(0, remaining),
      distanceRemainingMeters: Math.max(0, segmentLength - distanceAlong),
      progress:
        segmentLength > 0
          ? Math.min(1, Math.max(0, distanceAlong / segmentLength))
          : 0,
    }
  }

  function destinationName(): string {
    const dest = selectedOption.value?.destinationStop ?? destination.value?.stop
    return dest ? stopPrimaryName(dest, lang.value) : ''
  }

  function fireAlert(level: JourneyAlertLevel, stopsRemaining: number): void {
    const name = destinationName()
    alert.value = {
      level,
      destinationName: name,
      stopsRemaining,
      triggeredAt: Date.now(),
    }
    vibrateAlert(level)
    playAlertSound(level)

    const title =
      level === 'arrived'
        ? t('journey.arrivedTitle')
        : t('journey.alertTitle')
    const body =
      level === 'arrived'
        ? `${t('journey.arrivedMessage')}${name ? ` · ${name}` : ''}`
        : `${t('journey.alertMessage')}${name ? ` · ${name}` : ''}`
    showNotification(title, body)
  }

  /** Destination-approaching warnings; each level fires at most once per ride. */
  function checkAlerts(view: JourneyStopsView): void {
    if (view.remaining <= 0) {
      // Reached the destination stop — final alert + auto stop.
      if (!firedAlerts.has('arrived')) {
        firedAlerts.add('arrived')
        fireAlert('arrived', 0)
        phase.value = 'arrived'
        provider?.pause()
      }
      return
    }
    if (view.remaining <= 2 && !firedAlerts.has('prepare')) {
      firedAlerts.add('prepare')
      fireAlert('prepare', 2)
    } else if (view.remaining <= 1 && !firedAlerts.has('final')) {
      firedAlerts.add('final')
      fireAlert('final', 1)
    }
  }

  function startRide(option: JourneyOption): void {
    stopRide(false)

    const route = optionsRouteCache.get(option.routeId)
    if (!route || !buildSegment(option, route)) return

    selectedOption.value = option
    phase.value = 'active'
    firedAlerts.clear()
    alert.value = null
    optionsError.value = null

    // Permission is requested once, here, inside the user gesture.
    void requestNotificationPermission()

    provider = createSimulatedBusProvider({
      path: journeyPath.value ?? [],
      multiplier: multiplier.value,
    })

    const dispose = provider.onFix((fix) => {
      journeyPosition.value = { lat: fix.lat, lng: fix.lng, heading: fix.heading ?? 0 }
      const projection = projectPointOnPath(
        { lat: fix.lat, lng: fix.lng },
        journeyPath.value ?? [],
      )
      if (projection) {
        const view = computeStopsView(projection.distanceAlong)
        stopsView.value = view
        if (phase.value === 'active') checkAlerts(view)
      }
    })
    disposeFix = dispose

    // Immediately project the boarding point so the UI is right away correct.
    const first = journeyPath.value?.[0]
    if (first) {
      const startProjection = projectPointOnPath(
        { lat: first[0], lng: first[1] },
        journeyPath.value ?? [],
      )
      if (startProjection) {
        stopsView.value = computeStopsView(Math.max(0, startProjection.distanceAlong))
      }
    }
    provider.connect()
  }

  function setMultiplier(value: number): void {
    multiplier.value = Number.isFinite(value) && value > 0 ? value : SIM_MULTIPLIER
    // A restart re-creates nothing; adjust via the provider only when running.
    if (provider && phase.value !== 'idle') {
      // The simulated provider exposes setMultiplier directly.
      ;(provider as { setMultiplier(m: number): void }).setMultiplier(
        multiplier.value,
      )
    }
  }

  function pauseRide(): void {
    provider?.pause()
    if (phase.value === 'active') phase.value = 'paused'
  }

  function resumeRide(): void {
    if (phase.value === 'paused') {
      provider?.resume()
      phase.value = 'active'
    }
  }

  function restartRide(): void {
    if (!selectedOption.value) return
    firedAlerts.clear()
    alert.value = null
    provider?.restart()
    phase.value = 'active'
  }

  /** Ends the ride. `keepState=false` also clears the passenger marker. */
  function stopRide(keepState = true): void {
    disposeFix?.()
    disposeFix = null
    provider?.disconnect()
    provider = null
    journeyPosition.value = null
    journeyPath.value = null
    stopsView.value = null
    alert.value = null
    firedAlerts.clear()
    if (!keepState) {
      selectedOption.value = null
      if (phase.value !== 'idle' && phase.value !== 'planning') {
        phase.value = options.value.length > 0 ? 'options' : 'idle'
      }
    }
    if (keepState) phase.value = 'idle'
  }

  function endJourney(): void {
    stopRide(true)
    selectedOption.value = null
    phase.value = destination.value ? 'options' : 'idle'
  }

  function dismissAlert(): void {
    alert.value = null
  }

  // Cache loaded routes so startRide can slice the path synchronously.
  const optionsRouteCache = new Map<string, YbsRoute>()

  watch(options, async (list) => {
    if (list.length === 0) {
      optionsRouteCache.clear()
      return
    }
    // Warm the cache in the background; ybsRouteService caches these.
    for (const option of list) {
      if (optionsRouteCache.has(option.routeId)) continue
      try {
        optionsRouteCache.set(option.routeId, await loadRoute(option.routeId))
      } catch {
        // Route missing — startRide will simply no-op for it.
      }
    }
  })

  onScopeDispose(() => {
    stopRide(true)
  })

  return {
    phase,
    destination,
    selectingDestination,
    options,
    selectedOption,
    optionsError,
    journeyPosition,
    journeyPath,
    stopsView,
    alert,
    multiplier,
    isActive,
    beginDestinationSelection,
    cancelDestinationSelection,
    setDestination,
    clearDestination,
    searchOptions,
    startRide,
    pauseRide,
    resumeRide,
    restartRide,
    endJourney,
    dismissAlert,
    setMultiplier,
  }
}