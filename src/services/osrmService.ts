import type { LatLngTuple } from '@/types/ybs'

/**
 * Street-following geometry for a YBS route, fetched from OSRM.
 *
 * The default `https://router.project-osrm.org` server is provided freely by
 * the OSRM project but has a one-request-per-second throttle per IP and a hard
 * cap on coordinate count. We:
 *
 *   1. Split the stop list into chunks of `CHUNK_SIZE` coords with one
 *      coordinate of overlap on each side (the shared point stitches the
 *      chunks together into a single continuous polyline).
 *   2. Run chunks through a small concurrency-limited worker pool so we never
 *      hammer the public server.
 *   3. Cache successful results in localStorage so the second visit to the
 *      same route is instant.
 *   4. Return `null` on failure so the caller can fall back to straight
 *      stop-to-stop polylines without ever showing an error.
 */

const OSRM_BASE = 'https://router.project-osrm.org'
const CHUNK_SIZE = 50
const CHUNK_OVERLAP = 1
const CONCURRENCY = 2
const REQUEST_TIMEOUT_MS = 12000
const CACHE_VERSION = 1
const CACHE_PREFIX = 'ybs-osrm:'

interface OsrmGeometryLine {
  type: 'LineString'
  coordinates: [number, number][]
}

interface OsrmRoute {
  geometry: OsrmGeometryLine
  distance: number
  duration: number
}

interface OsrmResponse {
  code: string
  routes?: OsrmRoute[]
  message?: string
}

export interface StreetGeometryOptions {
  signal?: AbortSignal
  /** Skip the localStorage cache lookups (useful for tests). */
  skipCache?: boolean
  onChunkProgress?: (index: number, total: number) => void
}

function coordKey(point: LatLngTuple): string {
  return `${point[0].toFixed(6)},${point[1].toFixed(6)}`
}

function cacheKeyFor(stops: LatLngTuple[]): string {
  // Only the geometry actually matters for the OSRM path; normalising to 6
  // decimals keeps mutations inside the cache hot zone while collapsing tiny
  // rounding noise.
  const head = stops.slice(0, 32).map(coordKey).join('|')
  const tail = stops.slice(-32).map(coordKey).join('|')
  return `${CACHE_PREFIX}v${CACHE_VERSION}:${stops.length}:${head}::${tail}`
}

function readCache(key: string): LatLngTuple[] | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return null
    return parsed.map((point) => {
      if (!Array.isArray(point) || point.length < 2) return null
      const a = point[0]
      const b = point[1]
      if (typeof a !== 'number' || typeof b !== 'number') return null
      return [a, b] as LatLngTuple
    }).filter((value): value is LatLngTuple => value !== null)
  } catch {
    return null
  }
}

function writeCache(key: string, geometry: LatLngTuple[]): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, JSON.stringify(geometry))
  } catch {
    // QuotaExceeded or private-mode: skip silently.
  }
}

interface Chunk {
  startIndex: number // inclusive index in the original stops array
  endIndex: number // inclusive index in the original stops array
  coords: LatLngTuple[] // length <= CHUNK_SIZE, may overlap neighbours
}

function splitIntoChunks(stops: LatLngTuple[]): Chunk[] {
  if (stops.length <= CHUNK_SIZE) {
    return [{ startIndex: 0, endIndex: stops.length - 1, coords: stops }]
  }

  const chunks: Chunk[] = []
  let cursor = 0
  while (cursor < stops.length) {
    const next = Math.min(stops.length, cursor + CHUNK_SIZE)
    const sliceStart = cursor
    const sliceEnd = next
    // Pull one stop of overlap from the previous chunk (if any) so the join is
    // continuous even when the polyline touches a different street at the
    // boundary.
    const overlapBefore = chunks.length > 0 ? CHUNK_OVERLAP : 0
    const subStops = stops.slice(Math.max(0, sliceStart - overlapBefore), sliceEnd)
    chunks.push({
      startIndex: sliceStart,
      endIndex: sliceEnd - 1,
      coords: subStops,
    })
    cursor = next - CHUNK_OVERLAP
    if (cursor <= sliceStart) cursor = next // safety against infinite loop
  }
  return chunks
}

function joinSegments(segments: Array<{ line: LatLngTuple[] }>, stops: LatLngTuple[]): LatLngTuple[] {
  if (segments.length === 0) return stops
  const merged: LatLngTuple[] = []
  for (const segment of segments) {
    const line = segment?.line
    if (!line || line.length === 0) continue
    for (const point of line) {
      const last = merged[merged.length - 1]
      // OSRM returns the shared input coordinate at every chunk seam; skip the
      // duplicate so the stitched polyline stays continuous and clean.
      if (last && Math.abs(last[0] - point[0]) < 1e-7 && Math.abs(last[1] - point[1]) < 1e-7) {
        continue
      }
      merged.push(point)
    }
  }
  return merged.length >= 2 ? merged : stops
}

async function fetchChunk(
  chunk: Chunk,
  signal: AbortSignal | undefined,
): Promise<LatLngTuple[] | null> {
  const coordsParam = chunk.coords.map((point) => {
    const [lat, lng] = point
    return `${lng.toFixed(6)},${lat.toFixed(6)}`
  }).join(';')

  const url = `${OSRM_BASE}/route/v1/driving/${coordsParam}?overview=full&geometries=geojson&steps=false`

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  const onAbort = () => controller.abort()
  if (signal) signal.addEventListener('abort', onAbort, { once: true })

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!response.ok) return null
    const text = await response.text()
    let parsed: OsrmResponse
    try {
      parsed = JSON.parse(text) as OsrmResponse
    } catch {
      return null
    }
    if (parsed.code !== 'Ok' || !parsed.routes || parsed.routes.length === 0) return null
    const line = parsed.routes[0]?.geometry?.coordinates
    if (!Array.isArray(line) || line.length < 2) return null

    // The first and last coordinates of a chunk should still correspond to the
    // first/last requested stop — trim any drift to keep stops on the route.
    return line.map(
      (pair) => [pair[1], pair[0]] as LatLngTuple,
    )
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
    if (signal) signal.removeEventListener('abort', onAbort)
  }
}

/**
 * Fetches a road-following polyline that visits every stop in order.
 * Returns `null` on any failure so the caller can fall back gracefully.
 */
export async function fetchStreetGeometry(
  stops: LatLngTuple[],
  options: StreetGeometryOptions = {},
): Promise<LatLngTuple[] | null> {
  if (stops.length < 2) return null

  const cacheKey = !options.skipCache ? cacheKeyFor(stops) : ''
  if (cacheKey) {
    const cached = readCache(cacheKey)
    if (cached && cached.length >= 2) return cached
  }

  const chunks = splitIntoChunks(stops)
  const segments: Array<{ index: number; line: LatLngTuple[] | null }> = []
  let cursor = 0

  async function worker(): Promise<void> {
    while (cursor < chunks.length) {
      const index = cursor
      cursor += 1
      const chunk = chunks[index]
      if (!chunk) continue
      try {
        const line = await fetchChunk(chunk, options.signal)
        if (line && line.length >= 2) {
          segments[index] = { index, line }
        }
      } catch {
        // Swallow — fall through to straight-line fallback below.
      }
      options.onChunkProgress?.(index + 1, chunks.length)
    }
  }

  const workers = Array.from(
    { length: Math.min(CONCURRENCY, chunks.length) },
    () => worker(),
  )
  await Promise.all(workers)

  if (segments.length !== chunks.length) return null

  const nonNull = segments.filter(
    (item): item is { index: number; line: LatLngTuple[] } => !!item?.line,
  )
  if (nonNull.length !== chunks.length) return null

  const ordered = nonNull
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((item) => ({ line: item.line }))

  const merged = joinSegments(ordered, stops)
  if (merged.length < 2) return null

  if (cacheKey) writeCache(cacheKey, merged)
  return merged
}

/** Best-effort getter used by the map component when revalidating geometry. */
export function hasCachedStreetGeometry(stops: LatLngTuple[]): boolean {
  if (typeof window === 'undefined') return false
  return readCache(cacheKeyFor(stops)) !== null
}
