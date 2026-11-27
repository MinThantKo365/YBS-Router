import type { LatLngLiteral, LatLngTuple, YbsStop } from '@/types/ybs'

const EARTH_RADIUS_M = 6371008.8
const METRES_PER_DEGREE_LAT = 111132.95
const METRES_PER_DEGREE_LNG_AT_EQUATOR = 111319.49

export function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Great-circle distance between two points, in metres. */
export function haversineMeters(a: LatLngLiteral, b: LatLngLiteral): number {
  const dLat = toRadians(b.lat - a.lat)
  const dLng = toRadians(b.lng - a.lng)
  const lat1 = toRadians(a.lat)
  const lat2 = toRadians(b.lat)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Initial bearing from `a` to `b`, in degrees clockwise from north. */
export function bearingDegrees(a: LatLngLiteral, b: LatLngLiteral): number {
  const lat1 = toRadians(a.lat)
  const lat2 = toRadians(b.lat)
  const dLng = toRadians(b.lng - a.lng)
  const y = Math.sin(dLng) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)
  const deg = (Math.atan2(y, x) * 180) / Math.PI
  return (deg + 360) % 360
}

/** Cumulative distance (metres) at every path vertex. */
export function buildCumulativeDistances(path: LatLngTuple[]): number[] {
  const cumulative: number[] = []
  let total = 0
  for (let i = 0; i < path.length; i += 1) {
    const point = path[i]
    if (!point) continue
    if (i > 0) {
      const previous = path[i - 1]
      if (previous) {
        total += haversineMeters(
          { lat: previous[0], lng: previous[1] },
          { lat: point[0], lng: point[1] },
        )
      }
    }
    cumulative.push(total)
  }
  return cumulative
}

export interface PathPoint {
  lat: number
  lng: number
  heading: number
}

export interface PathWalker {
  /** Total length of the stop-to-stop polyline, in metres. */
  totalMeters: number
  /** Interpolated point at a given distance from the path start. */
  pointAt: (distanceMeters: number) => PathPoint
}

/** Pre-computes segment lengths so positions can be interpolated cheaply. */
export function createPathWalker(path: LatLngTuple[]): PathWalker {
  const cumulative = buildCumulativeDistances(path)
  const totalMeters = cumulative[cumulative.length - 1] ?? 0
  const first = path[0]

  return {
    totalMeters,
    pointAt(distanceMeters: number): PathPoint {
      if (!first) return { lat: 0, lng: 0, heading: 0 }
      if (path.length === 1 || totalMeters <= 0) {
        return { lat: first[0], lng: first[1], heading: 0 }
      }

      const distance = clamp(distanceMeters, 0, totalMeters)
      let low = 0
      let high = cumulative.length - 1
      while (low < high) {
        const mid = Math.ceil((low + high) / 2)
        const value = cumulative[mid]
        if (value !== undefined && value <= distance) low = mid
        else high = mid - 1
      }

      const index = Math.min(low, path.length - 2)
      const start = path[index]
      const end = path[index + 1]
      if (!start || !end) return { lat: first[0], lng: first[1], heading: 0 }

      const segmentStart = cumulative[index] ?? 0
      const segmentEnd = cumulative[index + 1] ?? segmentStart
      const segmentLength = segmentEnd - segmentStart
      const t = segmentLength > 0 ? (distance - segmentStart) / segmentLength : 0

      return {
        lat: start[0] + (end[0] - start[0]) * t,
        lng: start[1] + (end[1] - start[1]) * t,
        heading: bearingDegrees(
          { lat: start[0], lng: start[1] },
          { lat: end[0], lng: end[1] },
        ),
      }
    },
  }
}

export interface PathProjection {
  /** Snapped point on the polyline. */
  lat: number
  lng: number
  /** Distance from the start of the polyline to the snapped point. */
  distanceAlong: number
  /** Perpendicular distance from the query point to the polyline. */
  distanceFromPath: number
  segmentIndex: number
}

/**
 * Projects a point onto the closest segment of the path using a local
 * equirectangular approximation — accurate at city scale and cheap enough to
 * run on every GPS update.
 */
export function projectPointOnPath(
  point: LatLngLiteral,
  path: LatLngTuple[],
): PathProjection | null {
  if (path.length === 0) return null

  const single = path[0]
  if (!single) return null
  if (path.length === 1) {
    return {
      lat: single[0],
      lng: single[1],
      distanceAlong: 0,
      distanceFromPath: haversineMeters(point, { lat: single[0], lng: single[1] }),
      segmentIndex: 0,
    }
  }

  const cumulative = buildCumulativeDistances(path)
  const metresPerDegreeLng = Math.max(
    1,
    METRES_PER_DEGREE_LNG_AT_EQUATOR * Math.cos(toRadians(point.lat)),
  )

  let best: PathProjection | null = null

  for (let i = 0; i < path.length - 1; i += 1) {
    const a = path[i]
    const b = path[i + 1]
    if (!a || !b) continue

    const ax = (a[1] - point.lng) * metresPerDegreeLng
    const ay = (a[0] - point.lat) * METRES_PER_DEGREE_LAT
    const bx = (b[1] - point.lng) * metresPerDegreeLng
    const by = (b[0] - point.lat) * METRES_PER_DEGREE_LAT

    const dx = bx - ax
    const dy = by - ay
    const lengthSquared = dx * dx + dy * dy
    const t =
      lengthSquared > 0
        ? clamp(-(ax * dx + ay * dy) / lengthSquared, 0, 1)
        : 0

    const cx = ax + dx * t
    const cy = ay + dy * t
    const distanceFromPath = Math.hypot(cx, cy)

    if (best && distanceFromPath >= best.distanceFromPath) continue

    const segmentStart = cumulative[i] ?? 0
    const segmentEnd = cumulative[i + 1] ?? segmentStart

    best = {
      lat: point.lat + cy / METRES_PER_DEGREE_LAT,
      lng: point.lng + cx / metresPerDegreeLng,
      distanceAlong: segmentStart + (segmentEnd - segmentStart) * t,
      distanceFromPath,
      segmentIndex: i,
    }
  }

  return best
}

export interface StopsAlongRoute {
  nearest: YbsStop | null
  next: YbsStop | null
}

/**
 * Finds the stop nearest to a distance-along-route value and the next stop in
 * travel order. Stops are ordered by increasing `distanceFromStart`.
 */
export function findStopsAlongRoute(
  stops: YbsStop[],
  distanceAlong: number,
): StopsAlongRoute {
  let nearest: YbsStop | null = null
  let next: YbsStop | null = null

  for (const stop of stops) {
    if (
      !nearest ||
      Math.abs(stop.distanceFromStart - distanceAlong) <
        Math.abs(nearest.distanceFromStart - distanceAlong)
    ) {
      nearest = stop
    }
    if (!next && stop.distanceFromStart > distanceAlong + 1) next = stop
  }

  return { nearest, next }
}

export interface NearestStopResult {
  stop: YbsStop
  meters: number
}

/** Straight-line nearest stop, used when the fix is too far off-route to project. */
export function nearestStopByDistance(
  point: LatLngLiteral,
  stops: YbsStop[],
): NearestStopResult | null {
  let best: NearestStopResult | null = null
  for (const stop of stops) {
    const meters = haversineMeters(point, { lat: stop.lat, lng: stop.lng })
    if (!best || meters < best.meters) best = { stop, meters }
  }
  return best
}
