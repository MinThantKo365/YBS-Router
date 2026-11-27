import type {
  LatLngTuple,
  YbsRoute,
  YbsRouteSummary,
  YbsStop,
} from '@/types/ybs'
import { haversineMeters } from './geoService'

/**
 * Data adapter for the YBS-Bus-Data JSON files.
 *
 * Upstream shape (as of the checked-in dataset):
 * {
 *   "bus_line": "36",
 *   "route_info": { "Route Name": "36", "Line Name": "...", "Agency": "...",
 *                   "Route Type": "route", "Total Stops": "81 stops",
 *                   "QR Payment": "✅ Supported" },
 *   "stops": [ { "index": "1", "stop_name_en": "...", "stop_name_mm": "...",
 *                "road": "...", "latitude": 16.9, "longitude": 96.1 } ]
 * }
 *
 * The adapter is deliberately tolerant: it accepts numeric strings, alternate
 * key spellings and missing optional fields, and reports data problems as
 * warnings instead of throwing whenever the route is still usable.
 */

export type RouteErrorCode = 'not_found' | 'invalid' | 'network' | 'catalog'

export class RouteDataError extends Error {
  readonly code: RouteErrorCode

  constructor(code: RouteErrorCode, message: string) {
    super(message)
    this.name = 'RouteDataError'
    this.code = code
  }
}

type RawRecord = Record<string, unknown>

const NAME_EN_KEYS = ['stop_name_en', 'name_en', 'stop_name', 'stop', 'name']
const NAME_MY_KEYS = [
  'stop_name_mm',
  'name_mm',
  'stop_name_my',
  'name_my',
  'stop_name_mm3',
  'name',
]
const ROAD_KEYS = ['road', 'street', 'address', 'road_name']
const LAT_KEYS = ['latitude', 'lat', 'y', 'Lat']
const LNG_KEYS = ['longitude', 'lng', 'lon', 'long', 'x', 'Lng']
const INDEX_KEYS = ['index', 'seq', 'sequence', 'stop_index', 'order']

function asRecord(value: unknown): RawRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as RawRecord)
    : null
}

export function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function readString(record: RawRecord, keys: string[]): string {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  }
  return ''
}

function readNumber(record: RawRecord, keys: string[]): number | null {
  for (const key of keys) {
    const parsed = toFiniteNumber(record[key])
    if (parsed !== null) return parsed
  }
  return null
}

function leadingDigits(value: string): string {
  const match = value.trim().match(/^(\d+)/)
  return match?.[1] ?? ''
}

/** `ybs_36_data.json` -> `36`; `ybs_111_industrial_zone_data.json` -> `111_industrial_zone`. */
export function dataFileToId(fileName: string): string {
  return fileName
    .replace(/\.json$/i, '')
    .replace(/^ybs_/i, '')
    .replace(/_data$/i, '')
}

export function idToDataFile(id: string): string {
  return `ybs_${id}_data.json`
}

export function normalizeRouteId(value: string): string {
  return dataFileToId(value.trim())
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function resolveNumber(
  busLine: string,
  routeName: string,
  routeId: unknown,
  dataFile: string,
): string {
  const fromBusLine = leadingDigits(busLine)
  if (fromBusLine) return fromBusLine

  const numericId = toFiniteNumber(routeId)
  if (numericId !== null) return String(Math.trunc(numericId))

  const fromRouteName = leadingDigits(routeName)
  if (fromRouteName) return fromRouteName

  const fromFile = leadingDigits(dataFile.replace(/^ybs_/i, ''))
  if (fromFile) return fromFile

  return busLine || routeName || dataFileToId(dataFile) || 'Route'
}

/** Extracts "Industrial Zone" from "111 (Industrial Zone)". */
function deriveVariant(busLine: string, number: string): string {
  const trimmed = busLine.trim()
  if (!trimmed || trimmed === number) return ''

  // Parenthesised variant: "111 (Industrial Zone)".
  const parenthesised = trimmed.match(/^\d+\s*\((.+)\)\s*$/)
  let rest = parenthesised?.[1]?.trim() ?? ''

  // Separator variant: "123 - Taikkyi" / "9) Ward 87".
  if (!rest) {
    const separated = trimmed.match(/^\d+\s*[).:\-]\s*(.+)$/)
    rest = separated?.[1]?.trim() ?? ''
  }

  // Non-numeric labels ("APS", "Sula - Dala") are variants themselves.
  if (!rest && !leadingDigits(trimmed)) rest = trimmed

  rest = rest.replace(/^[[{]\s*/, '').replace(/\s*[\]}]$/, '').trim()
  return rest.toLowerCase() === number.toLowerCase() ? '' : rest
}

function buildSearchText(parts: Array<string | number>): string {
  return parts.join(' ').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** Builds a minimal summary when only a file name is known (catalog unavailable). */
export function buildSummaryFromDataFile(fileName: string): YbsRouteSummary {
  const id = dataFileToId(fileName)
  const number = leadingDigits(id) || id
  return {
    id,
    dataFile: fileName,
    number,
    variant: '',
    displayName: number,
    lineName: '',
    agency: '',
    routeType: '',
    qrPayment: '',
    totalStops: 0,
    searchText: buildSearchText([number, id.replace(/_/g, ' ')]),
  }
}

/** Normalises one entry from `YBS-Bus-Data/api/routes.json`. */
export function buildSummaryFromCatalogEntry(entry: unknown): YbsRouteSummary | null {
  const record = asRecord(entry)
  if (!record) return null

  const routeName = readString(record, ['route_name', 'routeName', 'name'])
  const busLine =
    readString(record, ['bus_line', 'busLine', 'line']) || routeName
  const declaredFile = readString(record, ['data_file', 'file', 'filename', 'dataFile'])
  const dataFile =
    declaredFile ||
    `ybs_${slugify(routeName || busLine)}_data.json`

  if (!dataFile) return null

  const id = dataFileToId(dataFile)
  const number = resolveNumber(
    busLine,
    routeName,
    record['route_id'] ?? record['routeId'] ?? record['id'],
    dataFile,
  )
  const variant = deriveVariant(busLine, number)
  const lineName = readString(record, ['line_name', 'lineName', 'description'])
  const agency = readString(record, ['agency', 'operator'])
  const routeType = readString(record, ['route_type', 'routeType', 'type'])
  const qrPayment = readString(record, ['qr_payment', 'qrPayment', 'payment'])
  const totalStops =
    toFiniteNumber(record['total_stops'] ?? record['totalStops'] ?? record['stops_count']) ?? 0

  return {
    id,
    dataFile,
    number,
    variant,
    displayName: variant ? `${number} · ${variant}` : number,
    lineName,
    agency,
    routeType,
    qrPayment,
    totalStops: Math.max(0, Math.round(totalStops)),
    searchText: buildSearchText([
      number,
      variant,
      busLine,
      routeName,
      lineName,
      agency,
      routeType,
      id.replace(/_/g, ' '),
    ]),
  }
}

function sortSummaries(routes: YbsRouteSummary[]): YbsRouteSummary[] {
  return [...routes].sort((a, b) => {
    const aNumber = Number(a.number)
    const bNumber = Number(b.number)
    const aNumeric = Number.isFinite(aNumber)
    const bNumeric = Number.isFinite(bNumber)
    if (aNumeric && bNumeric && aNumber !== bNumber) return aNumber - bNumber
    if (aNumeric !== bNumeric) return aNumeric ? -1 : 1
    const byDisplay = a.displayName.localeCompare(b.displayName)
    return byDisplay !== 0 ? byDisplay : a.id.localeCompare(b.id)
  })
}

/**
 * The upstream data contains one exact duplicate route (`ybs_203_data.json` is
 * a copy of `ybs_89_national_cancer_institute_data.json` with an added
 * `route_id`). Collapse entries whose catalog metadata is identical, keeping
 * the file whose name matches the route number.
 */
function dedupeSummaries(routes: YbsRouteSummary[]): YbsRouteSummary[] {
  const preferred = new Map<string, YbsRouteSummary>()

  for (const route of routes) {
    const signature = [
      route.number,
      route.lineName,
      route.agency,
      route.totalStops,
      route.variant,
    ].join('|')
    const existing = preferred.get(signature)
    if (!existing) {
      preferred.set(signature, route)
      continue
    }
    if (scoreFilenameMatch(route) > scoreFilenameMatch(existing)) {
      preferred.set(signature, route)
    }
  }

  return [...preferred.values()]
}

function scoreFilenameMatch(route: YbsRouteSummary): number {
  const id = route.id
  return id === route.number || id.startsWith(`${route.number}_`) ? 1 : 0
}

export function adaptCatalog(raw: unknown): YbsRouteSummary[] {
  const record = asRecord(raw)
  const list = Array.isArray(raw)
    ? raw
    : record && Array.isArray(record['routes'])
      ? record['routes']
      : []

  const summaries: YbsRouteSummary[] = []
  for (const entry of list) {
    const summary = buildSummaryFromCatalogEntry(entry)
    if (summary) summaries.push(summary)
  }

  return sortSummaries(dedupeSummaries(summaries))
}

export function buildSummariesFromFiles(fileNames: string[]): YbsRouteSummary[] {
  return sortSummaries(dedupeSummaries(fileNames.map(buildSummaryFromDataFile)))
}

function isValidLatitude(value: number): boolean {
  return Number.isFinite(value) && value >= -90 && value <= 90
}

function isValidLongitude(value: number): boolean {
  return Number.isFinite(value) && value >= -180 && value <= 180
}

interface ParsedStop {
  lat: number
  lng: number
  nameEn: string
  nameMy: string
  road: string
  rawIndex: number | null
}

function parseStop(entry: unknown): ParsedStop | null {
  const record = asRecord(entry)
  if (!record) return null

  const lat = readNumber(record, LAT_KEYS)
  const lng = readNumber(record, LNG_KEYS)
  if (lat === null || lng === null || !isValidLatitude(lat) || !isValidLongitude(lng)) {
    return null
  }

  const nameEn = readString(record, NAME_EN_KEYS)
  const nameMy = readString(record, NAME_MY_KEYS)

  return {
    lat,
    lng,
    nameEn,
    nameMy,
    road: readString(record, ROAD_KEYS),
    rawIndex: readNumber(record, INDEX_KEYS),
  }
}

/**
 * Converts a raw route file into the normalised `YbsRoute` model.
 * Throws `RouteDataError('invalid')` when fewer than two usable stops exist.
 */
export function adaptRoute(raw: unknown, summary: YbsRouteSummary): YbsRoute {
  const record = asRecord(raw)
  if (!record) {
    throw new RouteDataError('invalid', 'Route file is not a JSON object.')
  }

  const rawStops = Array.isArray(record['stops'])
    ? record['stops']
    : Array.isArray(record['bus_stops'])
      ? record['bus_stops']
      : Array.isArray(record['route_stops'])
        ? record['route_stops']
        : null

  if (!rawStops) {
    throw new RouteDataError('invalid', 'Route file has no stops array.')
  }

  const warnings: string[] = []
  const parsed: ParsedStop[] = []
  let skipped = 0
  let unnamed = 0

  for (const entry of rawStops) {
    const stop = parseStop(entry)
    if (!stop) {
      skipped += 1
      continue
    }
    if (!stop.nameEn && !stop.nameMy) unnamed += 1
    parsed.push(stop)
  }

  if (parsed.length < 2) {
    throw new RouteDataError(
      'invalid',
      `Route has only ${parsed.length} usable stop(s); at least two are required.`,
    )
  }

  const allIndexed = parsed.every((stop) => stop.rawIndex !== null)
  const uniqueIndexes =
    allIndexed &&
    new Set(parsed.map((stop) => stop.rawIndex)).size === parsed.length

  const ordered = uniqueIndexes
    ? [...parsed].sort((a, b) => (a.rawIndex ?? 0) - (b.rawIndex ?? 0))
    : parsed

  const stops: YbsStop[] = []
  let cumulative = 0

  ordered.forEach((stop, index) => {
    if (index > 0) {
      const previous = ordered[index - 1]
      if (previous) {
        cumulative += haversineMeters(
          { lat: previous.lat, lng: previous.lng },
          { lat: stop.lat, lng: stop.lng },
        )
      }
    }
    stops.push({
      seq: index + 1,
      nameEn: stop.nameEn,
      nameMy: stop.nameMy,
      road: stop.road,
      lat: stop.lat,
      lng: stop.lng,
      distanceFromStart: cumulative,
      distanceToNext: null,
    })
  })

  stops.forEach((stop, index) => {
    const next = stops[index + 1]
    stop.distanceToNext = next ? Math.max(0, next.distanceFromStart - stop.distanceFromStart) : null
  })

  if (skipped > 0) {
    warnings.push(`${skipped} stop(s) skipped because coordinates were missing or invalid.`)
  }
  if (unnamed > 0) {
    warnings.push(`${unnamed} stop(s) have no name in either language.`)
  }
  if (summary.totalStops > 0 && summary.totalStops !== stops.length) {
    warnings.push(
      `Catalog lists ${summary.totalStops} stops, but the file contains ${stops.length}.`,
    )
  }

  const info = asRecord(record['route_info']) ?? {}
  const lineName = summary.lineName || readString(info, ['Line Name', 'line_name', 'name'])
  const agency = summary.agency || readString(info, ['Agency', 'agency'])
  const routeType = summary.routeType || readString(info, ['Route Type', 'route_type'])
  const qrPayment = summary.qrPayment || readString(info, ['QR Payment', 'qr_payment'])

  const first = stops[0]
  const last = stops[stops.length - 1]
  if (!first || !last) {
    throw new RouteDataError('invalid', 'Route has no usable stops.')
  }

  let minLat = first.lat
  let minLng = first.lng
  let maxLat = first.lat
  let maxLng = first.lng
  for (const stop of stops) {
    minLat = Math.min(minLat, stop.lat)
    minLng = Math.min(minLng, stop.lng)
    maxLat = Math.max(maxLat, stop.lat)
    maxLng = Math.max(maxLng, stop.lng)
  }

  const path: LatLngTuple[] = stops.map((stop) => [stop.lat, stop.lng])

  // Some files describe a round trip: the stop list runs out to a turnaround
  // and comes back to the starting terminal (route 36, for example). Detect
  // that so the UI can name the real destination instead of a duplicate start.
  const isLoop =
    stops.length >= 4 &&
    haversineMeters(
      { lat: first.lat, lng: first.lng },
      { lat: last.lat, lng: last.lng },
    ) <= 150

  let destination = last
  if (isLoop) {
    let farthest = first
    let farthestMeters = -1
    for (const stop of stops) {
      const gap = haversineMeters(
        { lat: first.lat, lng: first.lng },
        { lat: stop.lat, lng: stop.lng },
      )
      if (gap > farthestMeters) {
        farthestMeters = gap
        farthest = stop
      }
    }
    if (farthestMeters >= 500) destination = farthest
  }

  return {
    ...summary,
    lineName,
    agency,
    routeType,
    qrPayment,
    totalStops: stops.length,
    stops,
    path,
    distanceMeters: last.distanceFromStart,
    bounds: [
      [minLat, minLng],
      [maxLat, maxLng],
    ],
    start: first,
    end: last,
    destination,
    isLoop,
    warnings,
  }
}
