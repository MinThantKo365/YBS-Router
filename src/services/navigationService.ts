import type { LatLngLiteral, LatLngTuple, JourneyOption, YbsRoute, YbsStop } from '@/types/ybs'
import { createPathWalker, haversineMeters } from './geoService'

/**
 * Google-Maps-style navigation planning for YBS bus journeys.
 *
 * The plan has at most two legs:
 *   1. walk — from the rider's position to the boarding stop,
 *   2. bus  — along the YBS route from the boarding stop to the destination.
 *
 * Instructions are derived from the *actual stop sequence* and straight-line
 * geometry of the dataset — no invented road turns, no fake GPS positions.
 */

export type NavPhase = 'walking' | 'boarding' | 'riding' | 'approaching' | 'arrived'

export type NavAlertLevel = 'prepare' | 'final' | 'arrived'

/** Straight-line radius that counts as "reached the stop". */
export const STOP_REACHED_RADIUS_M = 130

export interface NavPlan {
  option: JourneyOption
  route: YbsRoute
  /** Walking leg distance to the boarding stop (0 when already at it). */
  walkMeters: number
  /** Bus-leg path (boarding → destination stop coordinates). */
  busPath: LatLngTuple[]
  /** Route stops of the bus leg with distances rebased to 0 at boarding. */
  busStops: YbsStop[]
  /** Total bus-leg length in metres. */
  busMeters: number
}

/** Builds the navigation plan from a loaded route and the chosen option. */
export function buildNavPlan(option: JourneyOption, route: YbsRoute): NavPlan | null {
  const boardIndex = route.stops.findIndex((s) => s.seq === option.boardingStop.seq)
  const destIndex = route.stops.findIndex((s) => s.seq === option.destinationStop.seq)
  if (boardIndex < 0 || destIndex < 0 || destIndex <= boardIndex) return null

  const busPath = route.path.slice(boardIndex, destIndex + 1)
  if (busPath.length < 2) return null

  const offset = option.boardingStop.distanceFromStart
  const busStops = route.stops
    .slice(boardIndex, destIndex + 1)
    .map((stop) => ({ ...stop, distanceFromStart: stop.distanceFromStart - offset }))

  return {
    option,
    route,
    walkMeters: Math.max(0, option.boardingDistanceMeters ?? 0),
    busPath,
    busStops,
    busMeters: Math.max(0, option.destinationStop.distanceFromStart - offset),
  }
}

export interface NavInstruction {
  phase: NavPhase
  /** Myanmar instruction headline. */
  my: string
  /** English instruction. */
  en: string
  /** Distance to the current action point, when meaningful. */
  distanceMeters: number | null
  /** YBS bus number relevant to the phase. */
  busNumber: string
}

export interface NavUpdateInput {
  plan: NavPlan
  position: LatLngLiteral
  /** True once the rider has boarded (walk leg finished). */
  onBus: boolean
  /** Remaining stops along the bus leg, counted ahead of the projection. */
  remainingStops: number
  /** Straight-line metres to the destination stop. */
  distanceToDestination: number
  /** Progress 0..1 along the bus leg. */
  busProgress: number
  /** Stop just passed, when on the bus leg. */
  currentStop: YbsStop | null
  /** Next stop on the bus leg. */
  nextStop: YbsStop | null
  /** Metres to the next stop, when on the bus leg. */
  distanceToNextStop: number | null
  /** True when the rider is far from the bus path. */
  offRoute: boolean
  /** True when GPS heading is reliable. */
  headingReliable: boolean
}

/**
 * Pure turn-by-turn instruction builder — no side effects, so it is easy to
 * test and shared between real GPS and simulator modes.
 */
export function buildNavInstruction(input: NavUpdateInput): NavInstruction {
  const { plan, position } = input
  const boardStop = plan.option.boardingStop
  const destStop = plan.option.destinationStop
  const busNumber = plan.option.routeNumber

  const distanceToBoard = haversineMeters(position, boardStop)
  const onBus = input.onBus

  // ----- Bus leg: approaching / arrived first -----
  if (input.distanceToDestination <= STOP_REACHED_RADIUS_M) {
    return {
      phase: 'arrived',
      my: 'သင့်မှတ်တိုင်သို့ ရောက်ရှိပါပြီ',
      en: 'You have arrived at your stop',
      distanceMeters: input.distanceToDestination,
      busNumber,
    }
  }

  if (onBus && input.remainingStops <= 1) {
    return {
      phase: 'approaching',
      my: 'မှတ်တိုင်ဆင်းရန် အသင့်ပြင်ပါ',
      en: `Get ready to exit at ${destStop.nameEn || 'your stop'}`,
      distanceMeters: input.distanceToDestination,
      busNumber,
    }
  }

  if (onBus && input.remainingStops <= 2) {
    return {
      phase: 'approaching',
      my: 'သင့်မှတ်တိုင် နီးလာပါပြီ',
      en: 'Your destination is approaching',
      distanceMeters: input.distanceToDestination,
      busNumber,
    }
  }

  // ----- Walking leg -----
  if (!onBus) {
    if (distanceToBoard <= STOP_REACHED_RADIUS_M) {
      return {
        phase: 'boarding',
        my: `YBS ${busNumber} ကို စီးပါ`,
        en: `Board YBS ${busNumber}`,
        distanceMeters: 0,
        busNumber,
      }
    }
    return {
      phase: 'walking',
      my: 'ဘတ်စ်ကားမှတ်တိုင်သို့ လမ်းလျှောက်ပါ',
      en: 'Walk to the boarding stop',
      distanceMeters: distanceToBoard,
      busNumber,
    }
  }

  // ----- Riding between stops -----
  const next = input.nextStop
  const nextName = next?.nameMy || next?.nameEn || ''
  return {
    phase: 'riding',
    my: next
      ? `နောက်မှတ်တိုင် — ${nextName} အထိ ဆက်သွားပါ`
      : `${busNumber} လိုင်းပေါ်တွင် ဆက်သွားပါ`,
    en: next
      ? `Continue to the next stop — ${next.nameEn || nextName}`
      : `Stay on YBS ${busNumber}`,
    distanceMeters: input.distanceToNextStop,
    busNumber,
  }
}

/** Progression helper: which phase should the journey be in right now? */
export function resolveNavPhase(input: {
  distanceToBoarding: number
  distanceToDestination: number
  remainingStops: number
  wasOnBus: boolean
}): NavPhase {
  if (input.distanceToDestination <= STOP_REACHED_RADIUS_M) return 'arrived'
  if (input.wasOnBus) return input.remainingStops <= 2 ? 'approaching' : 'riding'
  if (input.distanceToBoarding <= STOP_REACHED_RADIUS_M) return 'boarding'
  return 'walking'
}

/** Distance-along-bus-leg helpers, shared by real and simulated modes. */
export function createBusLegTracker(plan: NavPlan) {
  const walker = createPathWalker(plan.busPath)

  return {
    totalMeters: walker.totalMeters,

    /** Closest point on the bus leg for a raw position. */
    project(point: LatLngLiteral): {
      distanceAlong: number
      distanceFromPath: number
    } | null {
      if (plan.busPath.length < 2 || walker.totalMeters <= 0) return null

      const metresPerDegLat = 111132.95
      const metresPerDegLng = Math.max(
        1,
        111319.49 * Math.cos((point.lat * Math.PI) / 180),
      )
      let best: { distanceAlong: number; distanceFromPath: number } | null = null
      let cumulative = 0

      for (let i = 0; i < plan.busPath.length - 1; i += 1) {
        const a = plan.busPath[i]
        const b = plan.busPath[i + 1]
        if (!a || !b) continue

        const ax = (a[1] - point.lng) * metresPerDegLng
        const ay = (a[0] - point.lat) * metresPerDegLat
        const bx = (b[1] - point.lng) * metresPerDegLng
        const by = (b[0] - point.lat) * metresPerDegLat
        const dx = bx - ax
        const dy = by - ay
        const lenSq = dx * dx + dy * dy
        const t = lenSq > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / lenSq)) : 0
        const cx = ax + dx * t
        const cy = ay + dy * t
        const distanceFromPath = Math.hypot(cx, cy)

        if (!best || distanceFromPath < best.distanceFromPath) {
          const segLen = Math.hypot(dx, dy)
          best = {
            distanceAlong: cumulative + segLen * t,
            distanceFromPath,
          }
        }
        cumulative += Math.hypot(dx, dy)
      }
      return best
    },
  }
}