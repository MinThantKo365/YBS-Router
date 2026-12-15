import { computed, onScopeDispose, ref, shallowRef } from 'vue'
import type {
  JourneyAlert,
  JourneyAlertLevel,
  JourneyOption,
  LatLngLiteral,
  YbsStop,
} from '@/types/ybs'
import type { NavAlertLevel, NavInstruction, NavPhase, NavPlan } from '@/services/navigationService'
import {
  STOP_REACHED_RADIUS_M,
  buildNavInstruction,
  buildNavPlan,
  createBusLegTracker,
  resolveNavPhase,
} from '@/services/navigationService'
import { createSimulatedBusProvider, type SimulatedBusProvider } from '@/services/locationService'
import { haversineMeters } from '@/services/geoService'
import {
  playAlertSound,
  requestNotificationPermission,
  showNotification,
  vibrateAlert,
} from '@/services/alertService'
import { useLocale } from './useLocale'

/**
 * Google-Maps-style navigation state, driven by ONE position stream.
 *
 * The same pipeline is fed by either source — they never mix:
 *   • `pushRealPosition` — the device's actual GPS fix, or
 *   • the built-in simulator (`startSimulator`), which moves a fake fix
 *     along the bus leg for testing.
 *
 * Turn-by-turn instructions come from the real YBS stop sequence only.
 */

const SIM_SPEED_KPH = 20
const SIM_DEFAULT_MULTIPLIER = 30

export interface NavigationState {
  active: boolean
  plan: NavPlan | null
  phase: NavPhase
  instruction: NavInstruction | null
  position: LatLngLiteral | null
  /** Straight-line metres to the destination stop. */
  distanceToDestination: number | null
  remainingStops: number
  distanceToNextStop: number | null
  currentStop: YbsStop | null
  nextStop: YbsStop | null
  progress: number
  alert: JourneyAlert | null
  source: 'gps' | 'simulated' | null
  simulatorRunning: boolean
  simulatorPaused: boolean
  offRoute: boolean
}

export function useNavigation() {
  const { t, lang } = useLocale()

  const active = ref(false)
  const plan = shallowRef<NavPlan | null>(null)
  const phase = ref<NavPhase>('walking')
  const instruction = shallowRef<NavInstruction | null>(null)
  const position = shallowRef<LatLngLiteral | null>(null)
  const remainingStops = ref(0)
  const distanceToNextStop = ref<number | null>(null)
  const currentStop = shallowRef<YbsStop | null>(null)
  const nextStop = shallowRef<YbsStop | null>(null)
  const progress = ref(0)
  const alert = shallowRef<JourneyAlert | null>(null)
  const source = ref<'gps' | 'simulated' | null>(null)
  const simulatorRunning = ref(false)
  const simulatorPaused = ref(false)
  const offRoute = ref(false)
  const distanceToBoarding = ref<number | null>(null)

  let tracker: ReturnType<typeof createBusLegTracker> | null = null
  let simulator: SimulatedBusProvider | null = null
  let onBus = false
  const firedAlerts = new Set<JourneyAlertLevel>()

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
    if (alert.value && alertTimer !== null) {
      const current = alert.value
      clearAlertTimer()
      alertTimer = setTimeout(() => {
        alertTimer = null
        fireAlert(level, stopsRemaining)
      }, ALERT_MIN_VISIBLE_MS[current.level])
      return
    }

    const destName = plan.value
      ? plan.value.option.destinationStop.nameMy || plan.value.option.destinationStop.nameEn
      : ''
    alert.value = {
      level,
      destinationName: destName,
      stopsRemaining,
      triggeredAt: Date.now(),
    }
    vibrateAlert(level)
    playAlertSound(level)

    const title =
      level === 'arrived' ? t('journey.arrivedTitle') : t('journey.alertTitle')
    const body =
      level === 'arrived'
        ? `${t('journey.arrivedMessage')}${destName ? ` · ${destName}` : ''}`
        : `${t('journey.alertMessage')}${destName ? ` · ${destName}` : ''}`
    showNotification(title, body)

    clearAlertTimer()
    alertTimer = setTimeout(() => {
      alertTimer = null
      if (alert.value?.triggeredAt) alert.value = null
    }, ALERT_MIN_VISIBLE_MS[level])
  }

  function dismissAlert(): void {
    clearAlertTimer()
    alert.value = null
  }

  /* ---------- The single position pipeline ---------- */

  function processPosition(next: LatLngLiteral, nextSource: 'gps' | 'simulated'): void {
    const currentPlan = plan.value
    if (!currentPlan || !tracker || !active.value) return
    if (phase.value === 'arrived') return

    source.value = nextSource
    position.value = next

    const boardStop = currentPlan.option.boardingStop
    const destStop = currentPlan.option.destinationStop
    const dBoard = haversineMeters(next, boardStop)
    const dDest = haversineMeters(next, destStop)
    distanceToBoarding.value = dBoard

    // ----- Bus-leg projection -----
    const projection = tracker.project(next)
    const offRouteNow =
      onBus && (projection === null || projection.distanceFromPath > 250)

    let rem = 0
    let cur: YbsStop | null = null
    let nxt: YbsStop | null = null
    let dNext: number | null = null
    let along = 0

    if (projection && onBus) {
      along = projection.distanceAlong
      for (const stop of currentPlan.busStops) {
        if (stop.distanceFromStart <= along + 5) cur = stop
        else if (!nxt) nxt = stop
      }
      rem = currentPlan.busStops.filter((s) => s.distanceFromStart > along + 5).length
      dNext = nxt ? Math.max(0, nxt.distanceFromStart - along) : null
    }

    // ----- Phase resolution -----
    const nextPhase = resolveNavPhase({
      distanceToBoarding: dBoard,
      distanceToDestination: dDest,
      remainingStops: rem,
      wasOnBus: onBus || dBoard <= STOP_REACHED_RADIUS_M,
    })
    if (nextPhase === 'boarding' || nextPhase === 'riding' || nextPhase === 'approaching') {
      onBus = true
    }
    phase.value = nextPhase
    offRoute.value = Boolean(offRouteNow)
    remainingStops.value = nextPhase === 'walking' || nextPhase === 'boarding' ? currentPlan.option.stopsBetween : rem
    distanceToNextStop.value = dNext
    currentStop.value = cur
    nextStop.value = nxt
    progress.value =
      currentPlan.busMeters > 0 ? Math.min(1, Math.max(0, along / currentPlan.busMeters)) : 0

    // ----- Instruction -----
    instruction.value = buildNavInstruction({
      plan: currentPlan,
      position: next,
      onBus,
      remainingStops: remainingStops.value,
      distanceToDestination: dDest,
      busProgress: progress.value,
      currentStop: cur,
      nextStop: nxt,
      distanceToNextStop: dNext,
      offRoute: offRoute.value,
      headingReliable: false,
    })

    // ----- Alerts (once per level) -----
    if (nextPhase === 'arrived') {
      if (!firedAlerts.has('arrived')) {
        firedAlerts.add('arrived')
        fireAlert('arrived', 0)
      }
      stopSimulator()
      return
    }
    if (nextPhase === 'approaching' && remainingStops.value <= 1 && !firedAlerts.has('final')) {
      firedAlerts.add('final')
      fireAlert('final', 1)
    } else if (nextPhase === 'approaching' && remainingStops.value <= 2 && !firedAlerts.has('prepare')) {
      firedAlerts.add('prepare')
      fireAlert('prepare', 2)
    }
  }

  /** Feed a REAL GPS fix. */
  function pushRealPosition(next: LatLngLiteral): void {
    if (!active.value || source.value === 'simulated') return
    processPosition(next, 'gps')
  }

  /* ---------- Simulator (separate, clearly labelled) ---------- */

  function stopSimulator(): void {
    simulator?.disconnect()
    simulator = null
    simulatorRunning.value = false
    simulatorPaused.value = false
  }

  function startSimulator(option: JourneyOption, route: Parameters<typeof buildNavPlan>[1]): void {
    const built = buildNavPlan(option, route)
    if (!built) return
    startWithPlan(built)
    source.value = 'simulated'

    // Feed fake fixes along the bus leg through the SAME pipeline.
    simulator = createSimulatedBusProvider({
      path: built.busPath,
      speedKph: SIM_SPEED_KPH,
      multiplier: SIM_DEFAULT_MULTIPLIER,
    })
    // Pretend to board immediately so the walk leg doesn't block the demo.
    onBus = true
    simulatorRunning.value = true
    simulator.onFix((fix) => {
      if (simulatorPaused.value) return
      processPosition({ lat: fix.lat, lng: fix.lng }, 'simulated')
    })
    simulator.connect()
  }

  function pauseSimulator(): void {
    simulator?.pause()
    simulatorPaused.value = true
  }

  function resumeSimulator(): void {
    simulator?.resume()
    simulatorPaused.value = false
  }

  /* ---------- Lifecycle ---------- */

  function startWithPlan(built: NavPlan): void {
    plan.value = built
    tracker = createBusLegTracker(built)
    active.value = true
    phase.value = 'walking'
    onBus = false
    firedAlerts.clear()
    alert.value = null
    clearAlertTimer()
    position.value = null
    remainingStops.value = built.option.stopsBetween
    progress.value = 0
    offRoute.value = false
    void requestNotificationPermission()
  }

  /** Start navigation in REAL GPS mode from a chosen option. */
  function start(option: JourneyOption, route: Parameters<typeof buildNavPlan>[1], userPosition: LatLngLiteral | null): void {
    const built = buildNavPlan(option, route)
    if (!built) return
    stopSimulator()
    startWithPlan(built)
    source.value = 'gps'
    if (userPosition) {
      processPosition(userPosition, 'gps')
    }
  }

  function end(): void {
    stopSimulator()
    clearAlertTimer()
    active.value = false
    plan.value = null
    tracker = null
    instruction.value = null
    position.value = null
    alert.value = null
    phase.value = 'walking'
    onBus = false
    firedAlerts.clear()
    source.value = null
  }

  const distanceToDestination = computed(() => {
    const p = position.value
    const dest = plan.value?.option.destinationStop
    if (!p || !dest) return null
    return haversineMeters(p, dest)
  })

  const state = computed<NavigationState>(() => ({
    active: active.value,
    plan: plan.value,
    phase: phase.value,
    instruction: instruction.value,
    position: position.value,
    distanceToDestination: distanceToDestination.value,
    remainingStops: remainingStops.value,
    distanceToNextStop: distanceToNextStop.value,
    currentStop: currentStop.value,
    nextStop: nextStop.value,
    progress: progress.value,
    alert: alert.value,
    source: source.value,
    simulatorRunning: simulatorRunning.value,
    simulatorPaused: simulatorPaused.value,
    offRoute: offRoute.value,
  }))

  onScopeDispose(() => {
    clearAlertTimer()
    stopSimulator()
  })

  return {
    state,
    start,
    startSimulator,
    pauseSimulator,
    resumeSimulator,
    pushRealPosition,
    end,
    dismissAlert,
    lang,
  }
}