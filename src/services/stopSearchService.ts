import type { LatLngTuple } from '@/types/ybs'
import { haversineMeters } from './geoService'
import { loadRoute, listDataFiles } from './ybsRouteService'

/**
 * Cross-route stop search.
 *
 * Lets the rider find every YBS bus that stops at a given stop name (English
 * or Myanmar) or on a given road. The first search triggers a background scan
 * of every route file; once built the index is cached in localStorage so
 * subsequent searches are immediate.
 *
 * The index stores ONE entry per normalised stop name. Each entry keeps a list
 * of `{ routeId, routeNumber, seq, nameEn, nameMy, road, lat, lng }` so the
 * UI can show "stop X · buses 36, 65, 89…" and click any chip to jump to that
 * route with the stop pre-selected.
 */

export interface StopMatchRoute {
  routeId: string
  routeNumber: string
  variant: string
  seq: number
}

export interface StopMatch {
  /** Stable id derived from the normalised stop name. */
  id: string
  nameEn: string
  nameMy: string
  road: string
  /** One representative coordinate (first occurrence). */
  lat: number
  lng: number
  buses: StopMatchRoute[]
}

interface IndexEntry {
  id: string
  nameEn: string
  nameMy: string
  road: string
  lat: number
  lng: number
  buses: StopMatchRoute[]
}

const STORAGE_KEY = 'ybs-stop-index:v1'

interface IndexPayload {
  builtAt: number
  files: string[]
  entries: IndexEntry[]
}

let cachedIndex: IndexPayload | null = null
let indexPromise: Promise<IndexPayload> | null = null

function normaliseText(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/\u200b/g, '')
    .toLowerCase()
    .trim()
    .replace(/[‘’“”]/g, '')
}

function stopKey(nameEn: string, nameMy: string, road: string): string {
  const en = normaliseText(nameEn)
  const my = normaliseText(nameMy)
  const rd = normaliseText(road)
  if (my) return `my:${my}`
  if (en) return `en:${en}`
  return `un:rd:${rd}`
}

function pickRepresentative(existing: IndexEntry | null, next: IndexEntry): IndexEntry {
  if (!existing) return next
  return {
    ...next,
    buses: mergeBuses(existing.buses, next.buses),
  }
}

function mergeBuses(a: StopMatchRoute[], b: StopMatchRoute[]): StopMatchRoute[] {
  const seen = new Set<string>()
  const result: StopMatchRoute[] = []
  for (const route of [...a, ...b]) {
    const key = `${route.routeId}#${route.seq}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(route)
  }
  return result
}

function readPersistedIndex(): IndexPayload | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as IndexPayload
    if (!parsed || !Array.isArray(parsed.entries) || !Array.isArray(parsed.files)) return null
    return parsed
  } catch {
    return null
  }
}

function persistIndex(payload: IndexPayload): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // Quota exceeded — drop silently; the in-memory cache is still usable.
  }
}

async function buildIndex(): Promise<IndexPayload> {
  const files = listDataFiles()
  const byId = new Map<string, IndexEntry>()

  // Crawl routes in small parallel batches so the UI stays responsive.
  const batchSize = 4
  let index = 0

  async function runBatch(): Promise<void> {
    while (index < files.length) {
      const myIndex = index
      index += 1
      const file = files[myIndex]
      if (!file) continue
      const id = file.replace(/^ybs_/i, '').replace(/_data\.json$/i, '')
      try {
        const route = await loadRoute(id)
        if (!route) continue
        for (const stop of route.stops) {
          const key = stopKey(stop.nameEn, stop.nameMy, stop.road)
          if (!key) continue
          const entry: IndexEntry = {
            id: key,
            nameEn: stop.nameEn,
            nameMy: stop.nameMy,
            road: stop.road,
            lat: stop.lat,
            lng: stop.lng,
            buses: [
              {
                routeId: route.id,
                routeNumber: route.number,
                variant: route.variant,
                seq: stop.seq,
              },
            ],
          }
          const existing = byId.get(key)
          byId.set(key, pickRepresentative(existing ?? null, entry))
        }
      } catch {
        // Ignore routes that fail to load; the rest of the index still works.
      }
    }
  }

  const workers = Array.from({ length: batchSize }, () => runBatch())
  await Promise.all(workers)

  const entries = [...byId.values()]
  const payload: IndexPayload = {
    builtAt: Date.now(),
    files,
    entries,
  }
  persistIndex(payload)
  return payload
}

export function getIndexStatus(): 'idle' | 'loading' | 'ready' | 'unavailable' {
  if (cachedIndex) return 'ready'
  if (indexPromise) return 'loading'
  const persisted = readPersistedIndex()
  if (persisted && persisted.entries.length > 0) return 'ready'
  return 'idle'
}

/** Kick off (or reuse) the background index build. Resolves to the payload. */
export function ensureIndex(): Promise<IndexPayload> {
  if (cachedIndex) return Promise.resolve(cachedIndex)
  if (indexPromise) return indexPromise

  const persisted = readPersistedIndex()
  if (persisted && persisted.entries.length > 0) {
    cachedIndex = persisted
    return Promise.resolve(persisted)
  }

  indexPromise = buildIndex()
    .then((payload) => {
      cachedIndex = payload
      return payload
    })
    .finally(() => {
      indexPromise = null
    })
  return indexPromise
}

export interface SearchOptions {
  limit?: number
}

function tokenise(query: string): string[] {
  return normaliseText(query)
    .split(/[\s,]+/)
    .filter((token) => token.length > 0)
}

export async function searchStops(
  query: string,
  options: SearchOptions = {},
): Promise<StopMatch[]> {
  const payload = await ensureIndex()
  const tokens = tokenise(query)
  if (tokens.length === 0) return []

  const limit = options.limit ?? 50
  const matches: Array<{ match: StopMatch; score: number }> = []

  for (const entry of payload.entries) {
    const haystack = normaliseText(
      [entry.nameEn, entry.nameMy, entry.road].filter(Boolean).join(' '),
    )
    let score = 0
    let matchedAll = true
    for (const token of tokens) {
      if (!haystack.includes(token)) {
        matchedAll = false
        break
      }
      // Earlier in the string + Myanmar matches (which are first in the
      // haystack for `mm:i18n` users) score higher.
      const idx = haystack.indexOf(token)
      score += 1000 - Math.min(idx, 999)
      if (entry.nameMy && normaliseText(entry.nameMy).includes(token)) score += 200
    }
    if (!matchedAll) continue

    matches.push({
      score,
      match: {
        id: entry.id,
        nameEn: entry.nameEn,
        nameMy: entry.nameMy,
        road: entry.road,
        lat: entry.lat,
        lng: entry.lng,
        buses: entry.buses
          .slice()
          .sort((a, b) => Number(a.routeNumber) - Number(b.routeNumber) || a.seq - b.seq),
      },
    })
  }

  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return a.match.nameEn.localeCompare(b.match.nameEn)
  })

  return matches.slice(0, limit).map((entry) => entry.match)
}

/**
 * Exact name lookup used by journey planning: finds the index entry whose
 * English or Myanmar stop name matches the given stop. Returns matches
 * sorted with the best (name-exact) entry first.
 */
export async function findStopsByName(
  stop: { nameEn: string; nameMy: string },
): Promise<StopMatch[]> {
  const payload = await ensureIndex()
  const en = normaliseText(stop.nameEn)
  const mm = normaliseText(stop.nameMy)
  if (!en && !mm) return []

  const results: StopMatch[] = []
  for (const entry of payload.entries) {
    const entryEn = normaliseText(entry.nameEn)
    const entryMm = normaliseText(entry.nameMy)
    const exact =
      (en !== '' && entryEn === en) || (mm !== '' && entryMm === mm)
    if (!exact) continue

    results.push({
      id: entry.id,
      nameEn: entry.nameEn,
      nameMy: entry.nameMy,
      road: entry.road,
      lat: entry.lat,
      lng: entry.lng,
      buses: entry.buses
        .slice()
        .sort(
          (a, b) =>
            Number(a.routeNumber) - Number(b.routeNumber) || a.seq - b.seq,
        ),
    })
  }
  return results
}

/**
 * Stops (by name) within `radiusMeters` of a point, nearest first.
 * Uses the index's representative coordinate for each stop name.
 */
export interface NearbyStopEntry {
  match: StopMatch
  meters: number
}

export async function findNearbyStops(
  point: { lat: number; lng: number },
  radiusMeters: number,
  limit = 12,
): Promise<NearbyStopEntry[]> {
  const payload = await ensureIndex()
  const results: NearbyStopEntry[] = []
  for (const entry of payload.entries) {
    const meters = haversineMeters(point, { lat: entry.lat, lng: entry.lng })
    if (meters > radiusMeters) continue
    results.push({
      meters,
      match: {
        id: entry.id,
        nameEn: entry.nameEn,
        nameMy: entry.nameMy,
        road: entry.road,
        lat: entry.lat,
        lng: entry.lng,
        buses: entry.buses
          .slice()
          .sort(
            (a, b) =>
              Number(a.routeNumber) - Number(b.routeNumber) || a.seq - b.seq,
          ),
      },
    })
  }
  results.sort((a, b) => a.meters - b.meters)
  return results.slice(0, limit)
}

export interface StopQuickMatch {
  match: StopMatch
  coordinate: LatLngTuple
}

/** Convenience helper used by the map to fly to a stop result. */
export async function lookupStop(nameEn: string, nameMy = ''): Promise<StopMatch | null> {
  const matches = await searchStops(nameMy || nameEn, { limit: 5 })
  if (matches.length === 0) return null
  const targetKey = stopKey(nameEn, nameMy, matches[0]?.road ?? '')
  return matches.find((match) => match.id === targetKey) ?? matches[0] ?? null
}
