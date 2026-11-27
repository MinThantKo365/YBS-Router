import type { YbsCatalogResult, YbsRoute, YbsRouteSummary } from '@/types/ybs'
import {
  adaptCatalog,
  adaptRoute,
  buildSummaryFromDataFile,
  buildSummariesFromFiles,
  idToDataFile,
  normalizeRouteId,
  RouteDataError,
} from './ybsDataAdapter'

/**
 * Route data access.
 *
 * The checked-in JSON files are bundled as assets at build time (via
 * `import.meta.glob(..., { query: '?url' })`) but fetched lazily at runtime, so
 * starting the app only downloads the catalog and the selected route — not the
 * whole 4.5 MB dataset. Swapping this for a REST backend later only means
 * changing the URL resolution in this module; the adapter and UI stay the same.
 */

const catalogModules = import.meta.glob('/YBS-Bus-Data/api/routes.json', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

const dataFileModules = import.meta.glob('/YBS-Bus-Data/ybs_*_data.json', {
  query: '?url',
  import: 'default',
}) as Record<string, () => Promise<string>>

const CATALOG_URL = Object.values(catalogModules)[0] ?? ''

const DATA_FILE_LOADERS = new Map<string, () => Promise<string>>()
for (const [key, loader] of Object.entries(dataFileModules)) {
  const fileName = key.split('/').pop()
  if (fileName) DATA_FILE_LOADERS.set(fileName, loader)
}

const DATA_FILE_NAMES = [...DATA_FILE_LOADERS.keys()].sort((a, b) =>
  a.localeCompare(b, 'en', { numeric: true }),
)

const FETCH_TIMEOUT_MS = 15000

export const DEFAULT_ROUTE_ID = '1'

let catalogCache: YbsCatalogResult | null = null
let catalogInFlight: Promise<YbsCatalogResult> | null = null

const routeCache = new Map<string, YbsRoute>()
const routeInFlight = new Map<string, Promise<YbsRoute>>()

function fetchJson(url: string): Promise<unknown> {
  return new Promise<unknown>((resolve, reject) => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

    fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
      .then(async (response) => {
        if (!response.ok) {
          throw new RouteDataError(
            'network',
            `HTTP ${response.status} while loading ${url}`,
          )
        }
        const text = await response.text()
        try {
          resolve(JSON.parse(text) as unknown)
        } catch {
          reject(new RouteDataError('invalid', `Invalid JSON in ${url}`))
        }
      })
      .catch((error: unknown) => {
        if (error instanceof RouteDataError) {
          reject(error)
        } else if (error instanceof DOMException && error.name === 'AbortError') {
          reject(new RouteDataError('network', `Timed out loading ${url}`))
        } else {
          reject(
            new RouteDataError(
              'network',
              error instanceof Error ? error.message : String(error),
            ),
          )
        }
      })
      .finally(() => clearTimeout(timer))
  })
}

export function listDataFiles(): string[] {
  return DATA_FILE_NAMES
}

export function resetCatalogCache(): void {
  catalogCache = null
}

/**
 * Loads the route catalog. If the catalog file is missing or unreadable the
 * service falls back to listing the data files themselves, so the selector
 * still works (without Myanmar line names).
 */
export async function loadCatalog(): Promise<YbsCatalogResult> {
  if (catalogCache) return catalogCache
  if (catalogInFlight) return catalogInFlight

  const task = (async (): Promise<YbsCatalogResult> => {
    const fallback = buildSummariesFromFiles(listDataFiles())

    if (!CATALOG_URL) {
      return {
        routes: fallback,
        degraded: true,
        error: 'Route catalog file is missing.',
      }
    }

    try {
      const raw = await fetchJson(CATALOG_URL)
      const routes = adaptCatalog(raw)
      if (routes.length === 0) {
        return { routes: fallback, degraded: true, error: 'Route catalog is empty.' }
      }
      return { routes, degraded: false, error: null }
    } catch (error) {
      return {
        routes: fallback,
        degraded: true,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  })()

  catalogInFlight = task
  try {
    const result = await task
    if (!result.degraded) catalogCache = result
    return result
  } finally {
    catalogInFlight = null
  }
}

async function resolveSummary(routeId: string): Promise<YbsRouteSummary> {
  const catalog = await loadCatalog()
  const summary = catalog.routes.find((route) => route.id === routeId)
  if (summary) return summary

  const fallbackFile = idToDataFile(routeId)
  if (DATA_FILE_LOADERS.has(fallbackFile)) return buildSummaryFromDataFile(fallbackFile)

  throw new RouteDataError('not_found', `No data file found for route "${routeId}".`)
}

/**
 * Loads, adapts and caches one route. Concurrent requests for the same route
 * share a promise; failures are not cached so a retry can succeed.
 */
export async function loadRoute(routeIdInput: string): Promise<YbsRoute> {
  const routeId = normalizeRouteId(routeIdInput)

  const cached = routeCache.get(routeId)
  if (cached) return cached

  const pending = routeInFlight.get(routeId)
  if (pending) return pending

  const task = (async (): Promise<YbsRoute> => {
    const summary = await resolveSummary(routeId)
    const loader = DATA_FILE_LOADERS.get(summary.dataFile)

    if (!loader) {
      throw new RouteDataError(
        'not_found',
        `Missing data file "${summary.dataFile}" for route "${routeId}".`,
      )
    }

    let url: string
    try {
      url = await loader()
    } catch (error) {
      throw new RouteDataError(
        'network',
        error instanceof Error ? error.message : String(error),
      )
    }

    const raw = await fetchJson(url)
    const route = adaptRoute(raw, summary)
    routeCache.set(routeId, route)
    return route
  })()

  routeInFlight.set(routeId, task)
  try {
    return await task
  } finally {
    routeInFlight.delete(routeId)
  }
}

export function getCachedRoute(routeId: string): YbsRoute | null {
  return routeCache.get(normalizeRouteId(routeId)) ?? null
}
