import type {
  BusFix,
  LatLngTuple,
  ProviderStatus,
} from '@/types/ybs'
import { createPathWalker } from './geoService'

/**
 * Live bus location plumbing.
 *
 * The bundled dataset has no real-time GPS, so the UI never treats a stop
 * coordinate as a vehicle position. Instead, every position comes from a
 * `BusLocationProvider`:
 *
 *   - `createSimulatedBusProvider` — demo movement along the route (clearly
 *     labelled as simulated in the UI).
 *   - `createWebSocketProvider`    — real feed over a WebSocket.
 *   - `createPollingProvider`      — real feed over HTTP polling.
 *
 * Live providers are configured through environment variables; when none is
 * set the UI reports "no live data" instead of inventing a position.
 */

export type BusFixListener = (fix: BusFix) => void
export type StatusListener = (status: ProviderStatus) => void
export type ErrorListener = (message: string) => void

export interface BusLocationProvider {
  readonly source: 'live' | 'simulated'
  readonly status: ProviderStatus
  connect(): void
  disconnect(): void
  onFix(listener: BusFixListener): () => void
  onStatus(listener: StatusListener): () => void
  onError(listener: ErrorListener): () => void
}

export interface SimulatedBusProvider extends BusLocationProvider {
  readonly source: 'simulated'
  setMultiplier(multiplier: number): void
  pause(): void
  resume(): void
  restart(): void
}

class Emitter<T> {
  private listeners = new Set<(value: T) => void>()

  subscribe(listener: (value: T) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  emit(value: T): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(value)
      } catch {
        // A faulty listener must not break the feed for everyone else.
      }
    }
  }

  clear(): void {
    this.listeners.clear()
  }
}

export interface SimulationOptions {
  path: LatLngTuple[]
  /** Realistic city-bus speed used for the reported speed value. */
  speedKph?: number
  /** Time acceleration; movement happens faster than the reported speed. */
  multiplier?: number
  tickMs?: number
}

const SIMULATION_BASE_SPEED_KPH = 20

export function createSimulatedBusProvider(
  options: SimulationOptions,
): SimulatedBusProvider {
  const walker = createPathWalker(options.path)
  const baseSpeedKph = options.speedKph ?? SIMULATION_BASE_SPEED_KPH
  const tickMs = options.tickMs ?? 500

  const fixEmitter = new Emitter<BusFix>()
  const statusEmitter = new Emitter<ProviderStatus>()
  const errorEmitter = new Emitter<string>()

  let multiplier = Math.max(1, options.multiplier ?? 30)
  let status: ProviderStatus = 'idle'
  let timer: ReturnType<typeof setInterval> | null = null
  let distanceAlong = 0
  let lastTick = 0
  let paused = false

  function setStatus(next: ProviderStatus): void {
    if (status === next) return
    status = next
    statusEmitter.emit(next)
  }

  function emitFix(): void {
    if (walker.totalMeters <= 0) {
      errorEmitter.emit('The selected route has no usable path to simulate.')
      return
    }
    const point = walker.pointAt(distanceAlong)
    fixEmitter.emit({
      lat: point.lat,
      lng: point.lng,
      heading: point.heading,
      speedKph: baseSpeedKph,
      timestamp: Date.now(),
      source: 'simulated',
      accuracyMeters: null,
    })
  }

  function stopTimer(): void {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }

  function tick(): void {
    if (paused) return
    const now = Date.now()
    const dt = lastTick > 0 ? Math.min(2, Math.max(0.05, (now - lastTick) / 1000)) : tickMs / 1000
    lastTick = now

    const metresPerSecond = (baseSpeedKph / 3.6) * multiplier
    distanceAlong = Math.min(walker.totalMeters, distanceAlong + metresPerSecond * dt)
    emitFix()

    if (distanceAlong >= walker.totalMeters) {
      stopTimer()
      paused = true
      setStatus('paused')
    }
  }

  function startTimer(): void {
    if (timer !== null) return
    lastTick = Date.now()
    timer = setInterval(tick, tickMs)
  }

  return {
    source: 'simulated',
    get status() {
      return status
    },
    connect() {
      if (status === 'connected') return
      paused = false
      if (distanceAlong >= walker.totalMeters) distanceAlong = 0
      setStatus('connecting')
      emitFix()
      startTimer()
      setStatus('connected')
    },
    disconnect() {
      stopTimer()
      paused = false
      setStatus('closed')
    },
    setMultiplier(next: number) {
      multiplier = Number.isFinite(next) && next > 0 ? next : 1
    },
    pause() {
      paused = true
      stopTimer()
      setStatus('paused')
    },
    resume() {
      if (walker.totalMeters <= 0) return
      if (distanceAlong >= walker.totalMeters) distanceAlong = 0
      paused = false
      setStatus('connecting')
      startTimer()
      setStatus('connected')
    },
    restart() {
      distanceAlong = 0
      paused = false
      lastTick = 0
      setStatus('connecting')
      emitFix()
      startTimer()
      setStatus('connected')
    },
    onFix: (listener) => fixEmitter.subscribe(listener),
    onStatus: (listener) => statusEmitter.subscribe(listener),
    onError: (listener) => errorEmitter.subscribe(listener),
  }
}

export interface ParsedBusPosition {
  lat: number
  lng: number
  heading: number | null
  speedKph: number | null
  accuracyMeters: number | null
  timestamp: number | null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function numeric(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function safeJsonParse(value: string): unknown {
  try {
    return JSON.parse(value) as unknown
  } catch {
    return null
  }
}

function readTimestamp(record: Record<string, unknown>): number | null {
  const raw = record['timestamp'] ?? record['ts'] ?? record['time'] ?? record['updatedAt'] ?? record['recordedAt']
  if (typeof raw === 'string' && !/^\d+(\.\d+)?$/.test(raw)) {
    const parsed = Date.parse(raw)
    return Number.isFinite(parsed) ? parsed : null
  }
  const value = numeric(raw)
  if (value === null) return null
  // Seconds since the epoch vs milliseconds.
  return value < 1e12 ? value * 1000 : value
}

function readHeading(record: Record<string, unknown>): number | null {
  const heading = numeric(record['heading'] ?? record['bearing'] ?? record['course'] ?? record['direction'])
  if (heading === null) return null
  return ((heading % 360) + 360) % 360
}

function readAccuracy(record: Record<string, unknown>): number | null {
  const accuracy = numeric(record['accuracy'] ?? record['acc'] ?? record['accuracyMeters'])
  return accuracy !== null && accuracy >= 0 ? accuracy : null
}

function readSpeedKph(record: Record<string, unknown>): number | null {
  const explicit = numeric(
    record['speedKph'] ?? record['speed_kmh'] ?? record['speedKmh'] ?? record['speed_kph'],
  )
  if (explicit !== null) return Math.max(0, explicit)

  // GPS "speed" is conventionally metres per second.
  const raw = numeric(record['speed'])
  if (raw === null) return null
  return Math.max(0, raw * 3.6)
}

function positionFromRecord(record: Record<string, unknown>): ParsedBusPosition | null {
  const lat = numeric(
    record['lat'] ?? record['latitude'] ?? record['Lat'] ?? record['y'],
  )
  const lng = numeric(
    record['lng'] ?? record['lon'] ?? record['longitude'] ?? record['Lng'] ?? record['x'],
  )

  if (lat === null || lng === null) return null
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null

  return {
    lat,
    lng,
    heading: readHeading(record),
    speedKph: readSpeedKph(record),
    accuracyMeters: readAccuracy(record),
    timestamp: readTimestamp(record),
  }
}

function parsePositionNode(node: unknown, depth = 0): ParsedBusPosition | null {
  if (depth > 5) return null

  if (typeof node === 'string') {
    return parsePositionNode(safeJsonParse(node), depth + 1)
  }

  if (Array.isArray(node)) {
    const lat = numeric(node[0])
    const lng = numeric(node[1])
    if (lat === null || lng === null) return null
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
    return {
      lat,
      lng,
      heading: null,
      speedKph: null,
      accuracyMeters: null,
      timestamp: null,
    }
  }

  const record = asRecord(node)
  if (!record) return null

  // GeoJSON Point / Feature<Point>
  if (record['type'] === 'Feature') {
    const geometry = asRecord(record['geometry'])
    if (geometry && Array.isArray(geometry['coordinates'])) {
      return parsePositionNode(geometry['coordinates'], depth + 1)
    }
  }
  if (record['type'] === 'Point' && Array.isArray(record['coordinates'])) {
    return parsePositionNode(record['coordinates'], depth + 1)
  }

  const direct = positionFromRecord(record)
  if (direct) return direct

  for (const key of ['data', 'payload', 'location', 'position', 'coords', 'coordinates', 'vehicle', 'bus']) {
    const child = record[key]
    if (child === undefined) continue
    const parsed = parsePositionNode(child, depth + 1)
    if (parsed) return parsed
  }

  return null
}

/**
 * Normalises common GPS payload shapes:
 *   { lat, lng } · { latitude, longitude } · [lat, lng] · GeoJSON Point
 *   { data: { position: { lat, lng } } } · JSON strings of any of the above
 */
export function parseBusPayload(payload: unknown): ParsedBusPosition | null {
  return parsePositionNode(payload)
}

export interface LiveTrackingConfig {
  websocketUrl: string
  pollingUrl: string
  pollingIntervalMs: number
}

function envString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export const liveTrackingConfig: LiveTrackingConfig = {
  websocketUrl: envString(import.meta.env.VITE_YBS_BUS_WS_URL),
  pollingUrl: envString(import.meta.env.VITE_YBS_BUS_API_URL),
  pollingIntervalMs: Math.max(
    2000,
    numeric(import.meta.env.VITE_YBS_BUS_POLL_MS) ?? 5000,
  ),
}

export function hasLiveTrackingSource(): boolean {
  return Boolean(liveTrackingConfig.websocketUrl || liveTrackingConfig.pollingUrl)
}

function createBaseProvider(source: 'live') {
  const fixEmitter = new Emitter<BusFix>()
  const statusEmitter = new Emitter<ProviderStatus>()
  const errorEmitter = new Emitter<string>()

  let status: ProviderStatus = 'idle'

  function setStatus(next: ProviderStatus): void {
    if (status === next) return
    status = next
    statusEmitter.emit(next)
  }

  function publish(parsed: ParsedBusPosition): void {
    fixEmitter.emit({
      lat: parsed.lat,
      lng: parsed.lng,
      heading: parsed.heading,
      speedKph: parsed.speedKph,
      timestamp: parsed.timestamp ?? Date.now(),
      source,
      accuracyMeters: parsed.accuracyMeters,
    })
  }

  return {
    fixEmitter,
    statusEmitter,
    errorEmitter,
    setStatus,
    publish,
    getStatus: () => status,
  }
}

export interface WebSocketOptions {
  url: string
  reconnect?: boolean
  maxReconnectDelayMs?: number
  maxReconnectAttempts?: number
}

export function createWebSocketProvider(options: WebSocketOptions): BusLocationProvider {
  const base = createBaseProvider('live')
  let socket: WebSocket | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let reconnectAttempt = 0
  let manuallyClosed = false

  function scheduleReconnect(): void {
    if (options.reconnect === false) return
    if (reconnectAttempt >= (options.maxReconnectAttempts ?? 6)) {
      base.errorEmitter.emit('Live GPS feed disconnected and could not reconnect.')
      return
    }
    reconnectAttempt += 1
    const delay = Math.min(
      options.maxReconnectDelayMs ?? 15000,
      1000 * 2 ** (reconnectAttempt - 1),
    )
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      open()
    }, delay)
  }

  function open(): void {
    if (typeof WebSocket === 'undefined') {
      base.setStatus('error')
      base.errorEmitter.emit('WebSocket is not supported in this browser.')
      return
    }

    manuallyClosed = false
    base.setStatus('connecting')

    try {
      socket = new WebSocket(options.url)
    } catch (error) {
      base.setStatus('error')
      base.errorEmitter.emit(
        `Could not open the GPS socket: ${error instanceof Error ? error.message : String(error)}`,
      )
      scheduleReconnect()
      return
    }

    socket.onopen = () => {
      reconnectAttempt = 0
      base.setStatus('connected')
    }

    socket.onmessage = (event: MessageEvent) => {
      if (typeof event.data !== 'string') {
        base.errorEmitter.emit('Received a non-text GPS message.')
        return
      }
      const parsed = parseBusPayload(event.data)
      if (!parsed) {
        base.errorEmitter.emit('Received a GPS message without valid coordinates.')
        return
      }
      base.publish(parsed)
    }

    socket.onerror = () => {
      base.setStatus('error')
      base.errorEmitter.emit('WebSocket connection error while receiving GPS data.')
    }

    socket.onclose = () => {
      socket = null
      base.setStatus('closed')
      if (!manuallyClosed) scheduleReconnect()
    }
  }

  return {
    source: 'live',
    get status() {
      return base.getStatus()
    },
    connect: open,
    disconnect() {
      manuallyClosed = true
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
      socket?.close()
      socket = null
      base.setStatus('closed')
    },
    onFix: (listener) => base.fixEmitter.subscribe(listener),
    onStatus: (listener) => base.statusEmitter.subscribe(listener),
    onError: (listener) => base.errorEmitter.subscribe(listener),
  }
}

export interface PollingOptions {
  url: string
  intervalMs?: number
}

export function createPollingProvider(options: PollingOptions): BusLocationProvider {
  const base = createBaseProvider('live')
  const intervalMs = Math.max(2000, options.intervalMs ?? 5000)
  let timer: ReturnType<typeof setInterval> | null = null
  let controller: AbortController | null = null
  let inFlight = false
  let stopped = true

  async function poll(): Promise<void> {
    if (inFlight || stopped) return
    inFlight = true
    controller = new AbortController()
    const timeout = setTimeout(() => controller?.abort(), 10000)

    try {
      const response = await fetch(options.url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const text = await response.text()
      const parsed = parseBusPayload(text)
      if (!parsed) throw new Error('Response did not contain valid coordinates')
      base.publish(parsed)
      base.setStatus('connected')
    } catch (error) {
      if (stopped) return
      base.setStatus('error')
      base.errorEmitter.emit(
        `GPS polling failed: ${error instanceof Error ? error.message : String(error)}`,
      )
    } finally {
      inFlight = false
      clearTimeout(timeout)
    }
  }

  return {
    source: 'live',
    get status() {
      return base.getStatus()
    },
    connect() {
      if (!stopped) return
      stopped = false
      base.setStatus('connecting')
      void poll()
      timer = setInterval(() => {
        void poll()
      }, intervalMs)
    },
    disconnect() {
      stopped = true
      if (timer !== null) {
        clearInterval(timer)
        timer = null
      }
      controller?.abort()
      controller = null
      base.setStatus('closed')
    },
    onFix: (listener) => base.fixEmitter.subscribe(listener),
    onStatus: (listener) => base.statusEmitter.subscribe(listener),
    onError: (listener) => base.errorEmitter.subscribe(listener),
  }
}

/** Returns the provider configured by env vars, or null when no feed is set. */
export function createConfiguredLiveProvider(): BusLocationProvider | null {
  if (liveTrackingConfig.websocketUrl) {
    return createWebSocketProvider({ url: liveTrackingConfig.websocketUrl })
  }
  if (liveTrackingConfig.pollingUrl) {
    return createPollingProvider({
      url: liveTrackingConfig.pollingUrl,
      intervalMs: liveTrackingConfig.pollingIntervalMs,
    })
  }
  return null
}
