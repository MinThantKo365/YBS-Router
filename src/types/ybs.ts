/**
 * Shared domain types for the YBS route explorer.
 *
 * The shapes here are the *normalised* shapes used by the UI. Raw JSON is
 * converted into these by `services/ybsDataAdapter.ts`, so the rest of the app
 * never depends on the upstream file layout.
 */

export type LatLngTuple = [number, number]

export interface LatLngLiteral {
  lat: number
  lng: number
}

export interface YbsStop {
  /** 1-based position in travel order. */
  seq: number
  nameEn: string
  nameMy: string
  road: string
  lat: number
  lng: number
  /** Straight-line distance from the first stop, in metres. */
  distanceFromStart: number
  /** Distance to the following stop, or null at the terminus. */
  distanceToNext: number | null
}

export interface YbsRouteSummary {
  /** Stable id derived from the data file name, e.g. `36`, `111_industrial_zone`. */
  id: string
  /** Original file name, e.g. `ybs_36_data.json`. */
  dataFile: string
  /** Bus number shown to riders, e.g. `36`, `197`. */
  number: string
  /** Suffix/variant from the data, e.g. `Industrial Zone`. */
  variant: string
  displayName: string
  /** Myanmar line name from the catalog. */
  lineName: string
  agency: string
  routeType: string
  qrPayment: string
  totalStops: number
  /** Pre-computed lower-case haystack for route search. */
  searchText: string
}

export interface YbsRoute extends YbsRouteSummary {
  stops: YbsStop[]
  /** Stop coordinates in travel order, `[lat, lng]` for Leaflet. */
  path: LatLngTuple[]
  /** Sum of straight lines between consecutive stops. */
  distanceMeters: number
  bounds: [LatLngTuple, LatLngTuple]
  start: YbsStop
  end: YbsStop
  /**
   * Nominal destination for riders. For one-way routes this equals `end`; for
   * round-trip files (where the list returns to the origin) it is the furthest
   * turnaround stop.
   */
  destination: YbsStop
  /** True when the stop list returns to the starting terminal. */
  isLoop: boolean
  /** Non-fatal data-quality notes (dropped stops, mismatched counts, ...). */
  warnings: string[]
}

export interface YbsCatalogResult {
  routes: YbsRouteSummary[]
  /** True when the catalog could not be used and files were listed instead. */
  degraded: boolean
  /** Technical detail for the degraded state; not user-facing prose. */
  error: string | null
}

export type BusFixSource = 'live' | 'simulated'

/** A single GPS observation for the tracked vehicle. */
export interface BusFix {
  lat: number
  lng: number
  heading: number | null
  speedKph: number | null
  timestamp: number
  source: BusFixSource
  accuracyMeters: number | null
}

export type ProviderStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'paused'
  | 'closed'
  | 'error'

export type BusTrackingMode = 'off' | 'simulated' | 'live'

export type UserLocationStatus =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'error'

export interface UserPosition {
  lat: number
  lng: number
  accuracyMeters: number | null
  timestamp: number
}

/* ---------- Live journey tracking ---------- */

export type JourneyPhase =
  | 'idle'
  | 'planning'
  | 'options'
  | 'active'
  | 'paused'
  | 'arrived'
  | 'error'

export interface JourneyDestination {
  stop: YbsStop
  /** Route the stop was clicked on — used for display context only. */
  sourceRouteId: string
}

/** One YBS bus that can take the rider from a boarding stop to the destination. */
export interface JourneyOption {
  routeId: string
  routeNumber: string
  variant: string
  displayName: string
  boardingStop: YbsStop
  destinationStop: YbsStop
  /** Straight-line distance from the user's fix to the boarding stop. */
  boardingDistanceMeters: number | null
  /** True when the rider has to walk to reach the boarding stop. */
  walkToBoard: boolean
  /** Number of stops ridden between boarding and destination (destination included). */
  stopsBetween: number
  /** Route distance boarding → destination, in metres. */
  distanceMeters: number
  /** True when no stop near the rider was found, so the ride starts at the route's first stop. */
  fromRouteStart: boolean
}

export type JourneyAlertLevel = 'prepare' | 'final' | 'arrived'

export interface JourneyAlert {
  level: JourneyAlertLevel
  destinationName: string
  stopsRemaining: number
  triggeredAt: number
}
