import type { JourneyOption, LatLngLiteral, YbsStop } from '@/types/ybs'
import { haversineMeters } from './geoService'
import { loadRoute } from './ybsRouteService'
import { findStopsByName } from './stopSearchService'

/**
 * Journey planning on the real YBS dataset.
 *
 * Given a destination stop (chosen on the map) and the rider's current GPS
 * fix, this finds every YBS bus number that:
 *   1. serves the destination stop (via the cross-route stop index), and
 *   2. has a boarding stop close enough to the rider's location.
 *
 * No stops or bus numbers are invented — everything comes from the bundled
 * `YBS-Bus-Data` files through `stopSearchService` and `ybsRouteService`.
 */

/** Max straight-line distance (metres) from the rider to accept a boarding stop. */
const BOARDING_RADIUS_M = 1800

function nameKey(stop: YbsStop): string {
  return `${stop.nameEn.trim().toLowerCase()}|${stop.nameMy.trim().toLowerCase()}`
}

/**
 * Loads the candidate routes serving the destination and keeps the ones where
 * the rider can board. Returns options sorted by boarding distance.
 */
export async function findJourneyOptions(
  destination: YbsStop,
  userPosition: LatLngLiteral | null,
): Promise<JourneyOption[]> {
  const matches = await findStopsByName(destination)
  if (matches.length === 0) return []

  const options: JourneyOption[] = []

  for (const match of matches) {
    // `match.buses` lists `{ routeId, routeNumber, variant, seq }` per bus.
    // Load each serving route (cached by ybsRouteService) and analyse stops.
    for (const bus of match.buses) {
      let route
      try {
        route = await loadRoute(bus.routeId)
      } catch {
        continue
      }
      if (!route) continue

      // Find this route's version of the destination stop by name. Routes
      // may list the same name twice (round trips); always take the first
      // occurrence so boarding always precedes the destination.
      const destinationStop: YbsStop | null =
        route.stops.find((stop) => nameKey(stop) === nameKey(destination)) ??
        route.stops.reduce<{ stop: YbsStop; meters: number } | null>(
          (best, stop) => {
            const meters = haversineMeters(destination, stop)
            return best && best.meters <= meters ? best : { stop, meters }
          },
          null,
        )?.stop ??
        null

      if (!destinationStop) continue

      // Boarding candidates: stops before the destination in travel order
      // that are near the rider's fix. Without a GPS fix every earlier stop
      // is a candidate and the closest one wins.
      const before = route.stops.filter((stop) => {
        if (stop.seq >= destinationStop.seq) return false
        // Round-trip routes list the same stop name twice (out and back).
        // Never board at a stop with the destination's name — that would be
        // a zero-stop journey.
        if (nameKey(stop) === nameKey(destinationStop)) return false
        return true
      })
      if (before.length === 0) continue

      const withDistance = userPosition
        ? before
            .map((stop) => ({ stop, meters: haversineMeters(userPosition, stop) }))
            .filter((entry) => entry.meters <= BOARDING_RADIUS_M)
        : before.map((stop) => ({
            stop,
            meters:
              stop.distanceFromStart -
              Math.min(...before.map((s) => s.distanceFromStart)),
          }))

      if (withDistance.length === 0) continue

      const best = withDistance.reduce((a, b) => (b.meters < a.meters ? b : a))
      const boardingStop = best.stop

      options.push({
        routeId: route.id,
        routeNumber: route.number,
        variant: route.variant,
        displayName: route.displayName,
        boardingStop,
        destinationStop,
        boardingDistanceMeters: userPosition ? best.meters : null,
        walkToBoard: userPosition !== null && best.meters > 150,
        stopsBetween: destinationStop.seq - boardingStop.seq,
        distanceMeters: Math.max(
          0,
          destinationStop.distanceFromStart - boardingStop.distanceFromStart,
        ),
        fromRouteStart: !userPosition,
      })
    }
  }

  // De-duplicate by route id (a stop name may index the same route twice),
  // keeping the closest boarding option.
  const byRoute = new Map<string, JourneyOption>()
  for (const option of options) {
    const existing = byRoute.get(option.routeId)
    if (
      !existing ||
      (option.boardingDistanceMeters ?? Infinity) <
        (existing.boardingDistanceMeters ?? Infinity)
    ) {
      byRoute.set(option.routeId, option)
    }
  }

  return [...byRoute.values()].sort(
    (a, b) =>
      (a.boardingDistanceMeters ?? Infinity) -
      (b.boardingDistanceMeters ?? Infinity),
  )
}