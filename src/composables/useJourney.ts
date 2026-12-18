import { computed, onScopeDispose, ref, shallowRef } from 'vue'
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
import { findJourneyOptions } from '@/services/journeyService'
import { findNearbyStops, type NearbyStopEntry } from '@/services/stopSearchService'
import { loadRoute } from '@/services/ybsRouteService'
import { haversineMeters } from '@/services/geoService'
import {
  playAlertSound,
  requestNotificationPermission,
  showNotification,
  vibrateAlert,
} from '@/services/alertService'
import { stopPrimaryName } from '@/utils/stopNames'

/**
 * Live journey tracking on the user's REAL GPS position.
 *
 * Flow: Open My Location → pick a destination stop → see the YBS buses that
 * can reach it → start the journey → the app follows the device's real
 * location and warns before reaching the destination stop
 * (မှတ်တိုင်ဆင်းရန် အသင့်ပြင်ပါ at 2 stops, again at 1 stop, arrival at the end).
 *
 * There is no simulation anywhere: `journeyPosition` is always the device's
 * actual GPS fix. The bus-route segment is used only to count remaining
 * stops along the route.
 */

/** Radius (metres) around the rider used for the "nearby stops" popup. */
export const NEARBY_RADIUS_M = 1200

/** Straight-line radius that counts as "reached the destination stop". */
const ARRIVAL_RADIUS_M = 130

/** Beyond this distance from the route segment the rider is flagged off-route. */
const OFF_ROUTE_RADIUS_M = 250

interface JourneyStopsView {
  current: YbsStop | null
  next: YbsStop | null
  /** Stops still to pass, including the destination stop itself. */
  remaining: number
  /** Straight-line distance to the destination stop, in metres. */
  distanceRemainingMeters: number | null
  /** 0..1 progress between boarding and destination. */
  progress: number
  /** True when the device is far from the route segment. */
  offRoute: boolean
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

  /** YBS stops within the rider's radius, shown as a popup. */
  const nearbyStops = shallowRef<NearbyStopEntry[]>([])
  const nearbyPopupVisible = ref(false)
  const nearbyLoading = ref(false)

  /** The user's REAL position while the journey is running. */
  const journeyPosition = shallowRef<{ lat: number; lng: number; accuracyMeters: number | null } | null>(null)
  /** Route segment used to count remaining stops (boarding → destination). */
  const journeyPath = shallowRef<LatLngTuple[] | null>(null)
  const stopsView = ref<JourneyStopsView | null>(null)
  const alert = shallowRef<JourneyAlert | null>(null)

  /** Route stops rebased to the ride segment. */
  let segmentStops: YbsStop[] = []
  let segmentLength = 0
  /** Alert levels already fired for this journey, to prevent repeats. */
  const firedAlerts = new Set<JourneyAlertLevel>()
  /** Distance of the last processed fix (informational). */
  let lastDistanceToDest: number | null = null

  let nearbyToken = 0
  /** Route cache so startJourney can slice the path synchronously. */
  const optionsRouteCache = new Map<string, YbsRoute>()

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
    nearbyPopupVisible.value = false
    // A new destination invalidates any previous options and journey.
    stopJourney(false)
    options.value = []
    selectedOption.value = null
  }

  /** Destination chosen from the nearby-stops popup (no route loaded yet). */
  function setDestinationFromMatch(
    entry: NearbyStopEntry,
    sourceRouteId: string,
    seq: number,
  ): void {
    const stop: YbsStop = {
      seq,
      nameEn: entry.match.nameEn,
      nameMy: entry.match.nameMy,
      road: entry.match.road,
      lat: entry.match.lat,
      lng: entry.match.lng,
      distanceFromStart: 0,
      distanceToNext: null,
    }
    setDestination(stop, sourceRouteId)
  }

  function clearDestination(): void {
    destination.value = null
    selectingDestination.value = false
    nearbyPopupVisible.value = false
    stopJourney(false)
    options.value = []
    selectedOption.value = null
    optionsError.value = null
    phase.value = 'idle'
  }

  /* ---------- Nearby stops popup ---------- */

  async function refreshNearbyStops(
    position: { lat: number; lng: number } | null,
  ): Promise<void> {
    const token = ++nearbyToken
    if (!position) {
      nearbyStops.value = []
      nearbyPopupVisible.value = false
      return
    }
    nearbyLoading.value = true
    try {
      const found = await findNearbyStops(position, NEARBY_RADIUS_M)
      if (token !== nearbyToken) return
      nearbyStops.value = found
    } catch {
      if (token !== nearbyToken) return
      nearbyStops.value = []
    } finally {
      if (token === nearbyToken) nearbyLoading.value = false
    }
  }

  function dismissNearbyPopup(): void {
    nearbyPopupVisible.value = false
  }

  function openNearbyPopup(): void {
    nearbyPopupVisible.value = nearbyStops.value.length > 0
  }

  async function showNearbyStops(
    position: { lat: number; lng: number } | null,
  ): Promise<void> {
    await refreshNearbyStops(position)
    openNearbyPopup()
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

  function cacheRoutes(list: JourneyOption[]): void {
    for (const option of list) {
      if (optionsRouteCache.has(option.routeId)) continue
      loadRoute(option.routeId)
        .then((route) => optionsRouteCache.set(option.routeId, route))
        .catch(() => {
          // Route missing — startJourney will simply no-op for it.
        })
    }
  }

  /* ---------- Live journey on real GPS ---------- */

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

  /** Nearest point on the route segment to the rider's real position. */
  function nearestPointOnSegment(
    point: { lat: number; lng: number },
  ): { lat: number; lng: number; distanceAlong: number; distanceFromPath: number } | null {
    const path = journeyPath.value
    if (!path || path.length < 2) return null

    // Walk the polyline and find the closest vertex-adjacent projection.
    let best: { lat: number; lng: number; distanceAlong: number; distanceFromPath: number } | null = null
    let cumulative = 0
    for (let i = 0; i < path.length - 1; i += 1) {
      const a = path[i]
      const b = path[i + 1]
      if (!a || !b) continue

      const ax = (a[1] - point.lng) * Math.cos((point.lat * Math.PI) / 180) * 111319.49
      const ay = (a[0] - point.lat) * 111132.95
      const bx = (b[1] - point.lng) * Math.cos((point.lat * Math.PI) / 180) * 111319.49
      const by = (b[0] - point.lat) * 111132.95
      const dx = bx - ax
      const dy = by - ay
      const lenSq = dx * dx + dy * dy
      const tRaw = lenSq > 0 ? -(ax * dx + ay * dy) / lenSq : 0
      const t = Math.min(1, Math.max(0, tRaw))
      const cx = ax + dx * t
      const cy = ay + dy * t
      const distanceFromPath = Math.hypot(cx, cy)

      if (!best || distanceFromPath < best.distanceFromPath) {
        const segLen = Math.hypot(dx, dy)
        best = {
          lat: point.lat + cy / 111132.95,
          lng: point.lng + cx / (Math.cos((point.lat * Math.PI) / 180) * 111319.49),
          distanceAlong: cumulative + segLen * t,
          distanceFromPath,
        }
      }
      cumulative += Math.hypot(dx, dy)
    }
    return best
  }

  function computeStopsView(position: { lat: number; lng: number }): JourneyStopsView {
    const projection = nearestPointOnSegment(position)
    const dest = segmentStops[segmentStops.length - 1]
    if (!dest) {
      return {
        current: null,
        next: null,
        remaining: 0,
        distanceRemainingMeters: null,
        progress: 0,
        offRoute: true,
      }
    }

    const offRoute =
      projection === null || projection.distanceFromPath > OFF_ROUTE_RADIUS_M

    // "Passed" = stops at or behind the rider's projected point on the route.
    const along = projection?.distanceAlong ?? 0
    let current: YbsStop | null = null
    let next: YbsStop | null = null

    for (const stop of segmentStops) {
      if (stop.distanceFromStart <= along + 5) {
        current = stop
      } else if (!next) {
        next = stop
      }
    }

    // Stops still to pass = the stops after the rider plus the destination
    // itself when it has not been reached.
    let remaining = segmentStops.filter(
      (stop) => stop.distanceFromStart > along + 5,
    ).length
    if (current && current.seq === dest.seq) remaining = 0

    const distanceToDest = haversineMeters(position, dest)

    return {
      current,
      next,
      remaining,
      distanceRemainingMeters: distanceToDest,
      progress:
        segmentLength > 0 ? Math.min(1, Math.max(0, along / segmentLength)) : 0,
      offRoute,
    }
  }

  function destinationName(): string {
    const dest = selectedOption.value?.destinationStop ?? destination.value?.stop
    return dest ? stopPrimaryName(dest, lang.value) : ''
  }

  /** Each alert stays on screen for at least this long (ms). */
  const ALERT_MIN_VISIBLE_MS: Record<JourneyAlertLevel, number> = {
    prepare: 7000,
    final: 6000,
    arrived: 9000,
  }

  let alertTimer: ReturnType<typeof setTimeout> | null = null

  function clearAlertTimer(): void {
    if (alertTimer !== null) {
      clearTimeout(alertTimer)
      alertTimer = null
    }
  }

  function fireAlert(level: JourneyAlertLevel, stopsRemaining: number): void {
    // Never replace an on-screen warning before its minimum display time;
    // the queued alert fires when the timer ends.
    if (alert.value && alertTimer !== null) {
      const current = alert.value
      clearAlertTimer()
      alertTimer = setTimeout(() => {
        alertTimer = null
        fireAlert(level, stopsRemaining)
      }, ALERT_MIN_VISIBLE_MS[current.level])
      return
    }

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

    clearAlertTimer()
    alertTimer = setTimeout(() => {
      alertTimer = null
      // Auto-dismiss once the minimum visible time has passed.
      if (alert.value?.triggeredAt) alert.value = null
    }, ALERT_MIN_VISIBLE_MS[level])
  }

  /**
   * Destination-approaching warnings on the REAL position; each level fires
   * at most once per journey. Remaining stops are counted along the route
   * segment; arrival is when the device is within `ARRIVAL_RADIUS_M`.
   */
  function checkAlerts(view: JourneyStopsView): void {
    const dest = segmentStops[segmentStops.length - 1]
    if (!dest) return

    const distanceToDest = view.distanceRemainingMeters ?? Infinity

    // Reached the destination stop.
    if (distanceToDest <= ARRIVAL_RADIUS_M) {
      if (!firedAlerts.has('arrived')) {
        firedAlerts.add('arrived')
        fireAlert('arrived', 0)
        phase.value = 'arrived'
      }
      return
    }

    // 1 stop remaining: the destination itself.
    if (view.remaining <= 1 && !firedAlerts.has('final')) {
      firedAlerts.add('final')
      fireAlert('final', 1)
      return
    }

    // 2 stops remaining.
    if (view.remaining <= 2 && !firedAlerts.has('prepare')) {
      firedAlerts.add('prepare')
      fireAlert('prepare', 2)
    }
  }

  /**
   * Feed a REAL GPS fix into the journey (called whenever the user's
   * position updates while the journey is running).
   */
  function updatePosition(
    position: { lat: number; lng: number; accuracyMeters?: number | null } | null,
  ): void {
    if (phase.value !== 'active' && phase.value !== 'paused') return
    if (!position) return

    journeyPosition.value = {
      lat: position.lat,
      lng: position.lng,
      accuracyMeters: position.accuracyMeters ?? null,
    }

    const view = computeStopsView(position)
    stopsView.value = view
    if (phase.value === 'active') {
      checkAlerts(view)
    }
    lastDistanceToDest = view.distanceRemainingMeters
  }

  function startJourney(
    option: JourneyOption,
    position: { lat: number; lng: number; accuracyMeters?: number | null } | null = null,
  ): void {
    stopJourney(false)

    const route = optionsRouteCache.get(option.routeId)
    if (!route || !buildSegment(option, route)) return

    selectedOption.value = option
    phase.value = 'active'
    firedAlerts.clear()
    lastDistanceToDest = null
    alert.value = null
    optionsError.value = null

    // Permission is requested once, here, inside the user gesture.
    void requestNotificationPermission()
    cacheRoutes(options.value)

    // Immediately compute the view from the current fix, if available.
    if (position) {
      journeyPosition.value = {
        lat: position.lat,
        lng: position.lng,
        accuracyMeters: position.accuracyMeters ?? null,
      }
    }
    if (journeyPosition.value) {
      updatePosition(journeyPosition.value)
    }
  }

  function pauseJourney(): void {
    if (phase.value === 'active') phase.value = 'paused'
  }

  function resumeJourney(): void {
    if (phase.value === 'paused') phase.value = 'active'
  }

  function restartJourney(): void {
    const option = selectedOption.value
    if (!option) return
    firedAlerts.clear()
    lastDistanceToDest = null
    alert.value = null
    phase.value = 'active'
    if (journeyPosition.value) updatePosition(journeyPosition.value)
  }

  /** Ends the journey. `keepState=false` also clears the rider marker. */
  function stopJourney(keepState = true): void {
    journeyPosition.value = null
    journeyPath.value = null
    stopsView.value = null
    alert.value = null
    firedAlerts.clear()
    lastDistanceToDest = null
    clearAlertTimer()
    if (!keepState) {
      selectedOption.value = null
      if (phase.value !== 'idle' && phase.value !== 'planning') {
        phase.value = options.value.length > 0 ? 'options' : 'idle'
      }
    }
    if (keepState) phase.value = 'idle'
  }

  function endJourney(): void {
    stopJourney(true)
    selectedOption.value = null
    phase.value = destination.value ? 'options' : 'idle'
  }

  function dismissAlert(): void {
    clearAlertTimer()
    alert.value = null
  }

  onScopeDispose(() => {
    clearAlertTimer()
    stopJourney(true)
  })

  return {
    phase,
    destination,
    selectingDestination,
    options,
    selectedOption,
    optionsError,
    nearbyStops,
    nearbyPopupVisible,
    nearbyLoading,
    refreshNearbyStops,
    dismissNearbyPopup,
    openNearbyPopup,
    showNearbyStops,
    setDestinationFromMatch,
    journeyPosition,
    journeyPath,
    stopsView,
    alert,
    isActive,
    beginDestinationSelection,
    cancelDestinationSelection,
    setDestination,
    clearDestination,
    searchOptions,
    startJourney,
    updatePosition,
    pauseJourney,
    resumeJourney,
    restartJourney,
    endJourney,
    dismissAlert,
  }
}