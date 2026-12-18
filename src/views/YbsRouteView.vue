<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import YbsAppHeader from '@/components/YbsAppHeader.vue'
import YbsBusSelector from '@/components/YbsBusSelector.vue'
import YbsCurrentLocation from '@/components/YbsCurrentLocation.vue'
import YbsIcon from '@/components/YbsIcon.vue'
import YbsJourneyAlert from '@/components/YbsJourneyAlert.vue'
import YbsJourneyPanel from '@/components/YbsJourneyPanel.vue'
import YbsNearbyStops from '@/components/YbsNearbyStops.vue'
import YbsNavigationView from '@/components/YbsNavigationView.vue'
import { useNavigation } from '@/composables/useNavigation'
import type { NearbyStopEntry } from '@/services/stopSearchService'
import YbsMap from '@/components/YbsMap.vue'
import YbsRouteInfo from '@/components/YbsRouteInfo.vue'
import YbsStopList from '@/components/YbsStopList.vue'
import YbsStopSearch from '@/components/YbsStopSearch.vue'
import { useBusLocation } from '@/composables/useBusLocation'
import { useJourney } from '@/composables/useJourney'
import { useLocale } from '@/composables/useLocale'
import { useUserLocation } from '@/composables/useUserLocation'
import { fetchStreetGeometry } from '@/services/osrmService'
import {
  DEFAULT_ROUTE_ID,
  loadCatalog,
  loadRoute,
  resetCatalogCache,
} from '@/services/ybsRouteService'
import { normalizeRouteId, RouteDataError } from '@/services/ybsDataAdapter'
import type { LatLngTuple, YbsRoute, YbsRouteSummary } from '@/types/ybs'

type TabId = 'routes' | 'search' | 'stops' | 'info' | 'bus' | 'journey' | 'nearest'

interface TabItem {
  id: TabId
  label: string
  icon: 'route' | 'search' | 'map-pin' | 'info' | 'bus' | 'navigation'
}

const { t, lang } = useLocale()

const routes = ref<YbsRouteSummary[]>([])
const catalogLoading = ref(true)
const catalogError = ref<string | null>(null)
const catalogDegraded = ref(false)

const search = ref('')
const selectedId = ref<string | null>(null)
const route = shallowRef<YbsRoute | null>(null)
const routeLoading = ref(false)
const routeError = ref<string | null>(null)
const selectedStopSeq = ref<number | null>(null)
const activeTab = ref<TabId>('routes')
const focusUserRequest = ref(0)

const mapRef = ref<InstanceType<typeof YbsMap> | null>(null)

let requestToken = 0

/* ---------- Street-following route geometry (OSRM) ---------- */

const STREETS_PREF_KEY = 'ybs:follow-streets'

function readStreetsPref(): boolean {
  try {
    return window.localStorage.getItem(STREETS_PREF_KEY) !== '0'
  } catch {
    return true
  }
}

const streetGeometry = shallowRef<LatLngTuple[] | null>(null)
const streetGeometryLoading = ref(false)
const streetGeometryEnabled = ref(readStreetsPref())

let streetToken = 0
let streetAbort: AbortController | null = null

async function refreshStreetGeometry(): Promise<void> {
  const current = route.value
  const token = ++streetToken
  streetAbort?.abort()

  if (!current || !streetGeometryEnabled.value) {
    streetGeometry.value = null
    streetGeometryLoading.value = false
    return
  }

  streetGeometryLoading.value = true
  const controller = new AbortController()
  streetAbort = controller
  const geometry = await fetchStreetGeometry(current.path, { signal: controller.signal })
  if (token !== streetToken) return
  streetGeometry.value = geometry
  streetGeometryLoading.value = false
}

function handleToggleStreets(): void {
  streetGeometryEnabled.value = !streetGeometryEnabled.value
  try {
    window.localStorage.setItem(STREETS_PREF_KEY, streetGeometryEnabled.value ? '1' : '0')
  } catch {
    // Ignore storage failures.
  }
  void refreshStreetGeometry()
}

watch(route, () => void refreshStreetGeometry())

/* ---------- Responsive panel state ---------- */

const isWide = ref(
  typeof window !== 'undefined' ? window.matchMedia('(min-width: 1240px)').matches : false,
)
if (typeof window !== 'undefined') {
  const wideQuery = window.matchMedia('(min-width: 1240px)')
  wideQuery.addEventListener('change', (event) => {
    isWide.value = event.matches
  })
}

const bottomPane = ref<'list' | 'search'>('list')
const sheetCollapsed = ref(false)

function handleTabClick(id: TabId): void {
  if (id === 'nearest') {
    handleOpenNearest()
    return
  }
  if (activeTab.value === id) {
    // Tapping the already-active tab hides/shows the content sheet (phones),
    // giving the map the full screen.
    sheetCollapsed.value = !sheetCollapsed.value
    return
  }
  activeTab.value = id
  sheetCollapsed.value = false
}

// Typing in the header search must show the filtered route list on phones,
// even when another tab was open.
watch(search, (value) => {
  if (!isWide.value && value.trim().length > 0) {
    activeTab.value = 'routes'
    sheetCollapsed.value = false
  }
})
const activePane = computed<'list' | 'search'>(() => {
  if (isWide.value) return bottomPane.value
  return activeTab.value === 'search' ? 'search' : 'list'
})

const {
  mode: busMode,
  providerStatus: busProviderStatus,
  fix: busFix,
  error: busError,
  multiplier: busMultiplier,
  paused: busPaused,
  now,
  liveAvailable,
  nearestStop,
  nextStop,
  distanceToNextMeters,
  progress: busProgress,
  isStale,
  atEnd,
  startSimulation,
  pauseSimulation,
  resumeSimulation,
  restartSimulation,
  stopTracking,
  setMultiplier,
  connectLive,
} = useBusLocation(route)

const {
  status: userStatus,
  position: userPosition,
  start: startUserLocation,
  toggle: toggleUserLocation,
} = useUserLocation()

const journey = useJourney()
const navigation = useNavigation()

const filteredRoutes = computed(() => {
  const tokens = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return routes.value
  return routes.value.filter((item) => tokens.every((token) => item.searchText.includes(token)))
})

const tabItems = computed<TabItem[]>(() => [
  { id: 'routes', label: t('tabs.routes'), icon: 'route' },
  { id: 'search', label: t('tabs.search'), icon: 'search' },
  { id: 'stops', label: t('tabs.stops'), icon: 'map-pin' },
  { id: 'nearest', label: t('journey.nearestStops'), icon: 'map-pin' },
  { id: 'journey', label: t('tabs.journey'), icon: 'navigation' },
  { id: 'info', label: t('tabs.info'), icon: 'info' },
  { id: 'bus', label: t('tabs.bus'), icon: 'bus' },
])

const stopCount = computed(() => route.value?.stops.length ?? 0)
const locating = computed(() => userStatus.value === 'requesting')

const busStatusLabel = computed(() => {
  if (busMode.value === 'simulated') return t('bus.status.simulated')
  if (busMode.value === 'live') return t('bus.status.live')
  return t('bus.status.unavailable')
})

const mapUserPosition = computed(() => {
  const position = userPosition.value
  if (!position) return null
  return {
    lat: position.lat,
    lng: position.lng,
    accuracyMeters: position.accuracyMeters,
  }
})

function routeErrorMessage(error: unknown): string {
  if (error instanceof RouteDataError) {
    switch (error.code) {
      case 'not_found':
        return t('error.notFound')
      case 'invalid':
        return t('error.invalid')
      case 'network':
        return t('error.network')
      default:
        return t('error.unknown')
    }
  }
  return t('error.unknown')
}

function pickInitialRouteId(list: YbsRouteSummary[]): string | null {
  try {
    const requested = new URLSearchParams(window.location.search).get('route')
    if (requested) {
      const normalized = normalizeRouteId(requested)
      if (list.some((item) => item.id === normalized)) return normalized
    }
  } catch {
    // Ignore malformed URLs.
  }

  if (list.some((item) => item.id === DEFAULT_ROUTE_ID)) return DEFAULT_ROUTE_ID
  return list[0]?.id ?? null
}

function updateUrl(routeId: string): void {
  try {
    const url = new URL(window.location.href)
    url.searchParams.set('route', routeId)
    window.history.replaceState({}, '', url)
  } catch {
    // Ignore history failures (sandboxed iframes, file URLs).
  }
}

async function selectRoute(routeId: string): Promise<void> {
  if (!routeId) return

  const token = ++requestToken
  selectedId.value = routeId
  routeLoading.value = true
  routeError.value = null
  selectedStopSeq.value = null

  try {
    const loaded = await loadRoute(routeId)
    if (token !== requestToken) return

    route.value = loaded
    updateUrl(loaded.id)

    if (window.matchMedia('(max-width: 1239px)').matches) {
      activeTab.value = 'stops'
    }
  } catch (error) {
    if (token !== requestToken) return
    route.value = null
    routeError.value = routeErrorMessage(error)
    if (import.meta.env.DEV) {
      console.error(`[YBS] Failed to load route "${routeId}"`, error)
    }
  } finally {
    if (token === requestToken) routeLoading.value = false
  }
}

async function bootstrap(force = false): Promise<void> {
  catalogLoading.value = true
  if (force) resetCatalogCache()

  try {
    const result = await loadCatalog()
    routes.value = result.routes
    catalogDegraded.value = result.degraded
    catalogError.value = result.error

    const initialId = pickInitialRouteId(result.routes)
    if (initialId) {
      await selectRoute(initialId)
    } else {
      route.value = null
      routeError.value = null
    }
  } catch (error) {
    catalogError.value = error instanceof Error ? error.message : String(error)
    routes.value = []
  } finally {
    catalogLoading.value = false
  }
}

function handleRetryRoute(): void {
  if (selectedId.value) void selectRoute(selectedId.value)
}

function handleRetryCatalog(): void {
  void bootstrap(true)
}

function handleMapStopSelection(seq: number): void {
  selectedStopSeq.value = seq
}

function handleJourneyDestination(stop: { seq: number }): void {
  const sourceRouteId = route.value?.id ?? ''
  // Look up the full stop object from the loaded route when possible.
  const fullStop = route.value?.stops.find((item) => item.seq === stop.seq)
  if (!fullStop) return
  journey.setDestination(fullStop, sourceRouteId)
  journey.searchOptions(userPosition.value)
}

/** Destination picked from the "stops near you" popup. */
function handleNearbyPick(entry: NearbyStopEntry): void {
  const firstBus = entry.match.buses[0]
  journey.setDestinationFromMatch(
    entry,
    firstBus?.routeId ?? '',
    firstBus?.seq ?? 1,
  )
  journey.searchOptions(userPosition.value)
}

function handleOpenLocation(): void {
  focusUserRequest.value += 1
  if (userStatus.value !== 'active') startUserLocation()
}

const nearestRequested = ref(false)

function handleOpenNearest(): void {
  nearestRequested.value = true
  if (userStatus.value !== 'active') {
    startUserLocation()
  } else if (userPosition.value) {
    void journey.showNearbyStops(userPosition.value).then(() => {
      nearestRequested.value = false
    })
  }
}

// When the rider turns GPS on (or moves), refresh the nearby-stop popup,
// re-find buses from the new location, and feed the active journey.
watch(
  () => userPosition.value,
  (position) => {
    if (!position) return
    void (async () => {
      await journey.refreshNearbyStops(position)
      if (nearestRequested.value) {
        nearestRequested.value = false
        journey.openNearbyPopup()
      }
    })()
    journey.updatePosition(position)
    if (navigation.state.value.active) {
      navigation.pushRealPosition({ lat: position.lat, lng: position.lng })
    }
    if (journey.destination.value) {
      journey.searchOptions(position)
    }
  },
)

const journeyPanelVisible = ref(false)

function handleOpenJourney(): void {
  journeyPanelVisible.value = true
  activeTab.value = 'journey'
  if (!isWide.value) sheetCollapsed.value = false
}

function handlePickDestination(): void {
  journey.beginDestinationSelection()
  if (!isWide.value) {
    // Phones: collapse the sheet so the map is tappable.
    sheetCollapsed.value = true
  }
}

function handleCancelDestination(): void {
  journey.clearDestination()
}

/* ---------- Google-Maps-style navigation ---------- */

const recenterRequest = ref(0)

/** Start navigation (real GPS or simulator) from a chosen bus option. */
async function handleStartNavigation(
  option: import('@/types/ybs').JourneyOption,
  simulate = false,
): Promise<void> {
  let loadedRoute = route.value && route.value.id === option.routeId ? route.value : null
  if (!loadedRoute) {
    try {
      loadedRoute = await loadRoute(option.routeId)
    } catch {
      return
    }
  }

  navigation.end()
  if (simulate) {
    navigation.startSimulator(option, loadedRoute)
  } else {
    const pos = userPosition.value
    navigation.start(option, loadedRoute, pos ? { lat: pos.lat, lng: pos.lng } : null)
  }
  recenterRequest.value += 1
}

function handleEndNavigation(): void {
  navigation.end()
}

function handleDoneNavigation(): void {
  // Arrival: finish navigation and stop GPS tracking when no longer needed.
  navigation.end()
  if (journey.destination.value) {
    journey.endJourney()
  }
}

/** Rider position shown during navigation: the navigation feed or the GPS fix. */
const navMapPosition = computed(() => {
  const navPos = navigation.state.value.position
  if (navPos) return navPos
  if (navigation.state.value.active) return mapUserPosition.value
  return journey.journeyPosition.value
})

/** Dashed walking leg from the rider to the boarding stop. */
const navWalkPath = computed<LatLngTuple[] | null>(() => {
  const state = navigation.state.value
  if (!state.active || state.phase !== 'walking') return null
  const pos = navMapPosition.value
  const board = state.plan?.option.boardingStop
  if (!pos || !board) return null
  return [
    [pos.lat, pos.lng],
    [board.lat, board.lng],
  ]
})

function handleListStopSelection(seq: number): void {
  selectedStopSeq.value = seq
  mapRef.value?.focusStop(seq)
}

async function handleStopPick(routeId: string, seq: number): Promise<void> {
  if (selectedId.value !== routeId || !route.value) {
    await selectRoute(routeId)
  }
  selectedStopSeq.value = seq
  mapRef.value?.focusStop(seq)
  if (!isWide.value) activeTab.value = 'stops'
}

function handleLocateFromMap(): void {
  focusUserRequest.value += 1
  if (userStatus.value === 'active' || userStatus.value === 'requesting') return
  startUserLocation()
}

function handleToggleUserLocation(): void {
  focusUserRequest.value += 1
  toggleUserLocation()
}

/* ---------- Full-screen map ---------- */

const mapFullscreen = ref(false)

function handleToggleFullscreen(): void {
  mapFullscreen.value = !mapFullscreen.value
}

function handleGlobalKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && mapFullscreen.value) mapFullscreen.value = false
}

onMounted(() => window.addEventListener('keydown', handleGlobalKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', handleGlobalKeydown))

onMounted(() => {
  void bootstrap()
})

watch(
  [route, lang],
  () => {
    document.title = route.value
      ? `YBS ${route.value.number} · ${t('app.title')}`
      : t('app.title')
  },
  { immediate: true },
)
</script>

<template>
  <div class="ybs-app" :class="{ 'is-map-full': mapFullscreen }">
    <YbsAppHeader
      v-model:search="search"
      v-model:language="lang"
      :route-count="filteredRoutes.length"
      :tracking="busMode"
    />

    <main
      class="ybs-body"
      :class="{
        'is-sheet-collapsed': sheetCollapsed,
        'has-journey':
          journey.destination.value !== null || journeyPanelVisible,
      }"
    >
      <nav class="panel-tabs" :aria-label="t('tabs.label')" role="tablist">
        <button
          v-for="tab in tabItems"
          :key="tab.id"
          type="button"
          role="tab"
          class="panel-tabs__btn"
          :class="{ 'is-active': activeTab === tab.id }"
          :aria-selected="activeTab === tab.id"
          @click="handleTabClick(tab.id)"
        >
          <YbsIcon :name="tab.icon" :size="32" :stroke-width="2.4" />
          <span>{{ tab.label }}</span>
          <span v-if="tab.id === 'stops' && stopCount" class="panel-tabs__count">{{ stopCount }}</span>
          <span
            v-else-if="tab.id === 'routes' && filteredRoutes.length"
            class="panel-tabs__count panel-tabs__count--routes"
          >
            {{ filteredRoutes.length }}
          </span>
        </button>
      </nav>

      <section class="area area-map" aria-label="Interactive route map">
        <YbsMap
          ref="mapRef"
          :route="route"
          :selected-stop-seq="selectedStopSeq"
          :bus-fix="busFix"
          :tracking-mode="busMode"
          :bus-status-label="busStatusLabel"
          :user-position="mapUserPosition"
          :locating="locating"
          :focus-user-request="focusUserRequest"
          :destination-stop="journey.destination.value?.stop ?? null"
          :journey-position="navMapPosition"
          :journey-path="navigation.state.value.plan?.busPath ?? null"
          :selecting-destination="journey.selectingDestination.value"
          :follow-journey="journey.isActive.value"
          :navigation-mode="navigation.state.value.active"
          :walk-path="navWalkPath"
          :recenter-request="recenterRequest"
          :street-geometry="streetGeometry"
          :street-geometry-loading="streetGeometryLoading"
          :street-geometry-enabled="streetGeometryEnabled"
          :fullscreen="mapFullscreen"
          @select-stop="handleMapStopSelection"
          @journey-destination="handleJourneyDestination"
          @open-journey="handleOpenJourney"
          @locate-me="handleLocateFromMap"
          @toggle-streets="handleToggleStreets"
          @toggle-fullscreen="handleToggleFullscreen"
        />

        <YbsNavigationView
          v-if="navigation.state.value.active"
          :state="navigation.state.value"
          @recenter="recenterRequest += 1"
          @pause="navigation.pauseSimulator()"
          @resume="navigation.resumeSimulator()"
          @end="handleEndNavigation"
          @done="handleDoneNavigation"
        />

        <YbsJourneyAlert
          :alert="navigation.state.value.alert ?? journey.alert.value"
          @dismiss="navigation.dismissAlert(); journey.dismissAlert()"
        />

        <YbsNearbyStops
          :stops="journey.nearbyStops.value"
          :visible="journey.nearbyPopupVisible.value"
          :loading="journey.nearbyLoading.value"
          @pick="handleNearbyPick"
          @dismiss="journey.dismissNearbyPopup"
        />

        <div v-if="routeLoading" class="map-overlay" role="status">
          <span class="spinner" />
          <p>{{ t('route.loading') }}</p>
        </div>

        <div v-else-if="routeError" class="map-overlay map-overlay--error">
          <span class="map-overlay__icon">
            <YbsIcon name="alert-triangle" :size="22" />
          </span>
          <p>{{ routeError }}</p>
          <button type="button" class="btn btn--primary btn--sm" @click="handleRetryRoute">
            <YbsIcon name="refresh" :size="14" />
            {{ t('error.retry') }}
          </button>
        </div>
      </section>

      <section class="area area-selector" :class="{ 'is-active': activeTab === 'routes' }">
        <YbsBusSelector
          :routes="filteredRoutes"
          :selected-id="selectedId"
          :loading="catalogLoading"
          :error="catalogError"
          :degraded="catalogDegraded"
          :total-routes="routes.length"
          @select="selectRoute"
          @retry="handleRetryCatalog"
        />
      </section>

      <section
        class="area area-stops"
        :class="{ 'is-active': activeTab === 'stops' || activeTab === 'search' }"
      >
        <div class="stops-shell">
          <div v-if="isWide" class="stops-switch" :aria-label="t('stopsPanel.label')">
            <button
              type="button"
              class="stops-switch__btn"
              :class="{ 'is-active': activePane === 'list' }"
              @click="bottomPane = 'list'"
            >
              <YbsIcon name="map-pin" :size="13" />
              {{ t('stopsPanel.list') }}
            </button>
            <button
              type="button"
              class="stops-switch__btn"
              :class="{ 'is-active': activePane === 'search' }"
              @click="bottomPane = 'search'"
            >
              <YbsIcon name="search" :size="13" />
              {{ t('stopsPanel.find') }}
            </button>
          </div>
          <div class="stops-pane" :class="{ 'is-shown': activePane === 'list' }">
            <YbsStopList
              :route="route"
              :selected-seq="selectedStopSeq"
              :loading="routeLoading"
              @select="handleListStopSelection"
            />
          </div>
          <div class="stops-pane" :class="{ 'is-shown': activePane === 'search' }">
            <YbsStopSearch @pick="handleStopPick" />
          </div>
        </div>
      </section>

      <section class="area area-info" :class="{ 'is-active': activeTab === 'info' }">
        <YbsRouteInfo
          :route="route"
          :loading="routeLoading"
          :error="routeError"
          :bus-mode="busMode"
          :next-stop="nextStop"
          :has-bus-fix="Boolean(busFix)"
          @retry="handleRetryRoute"
        />
      </section>

      <section class="area area-journey" :class="{ 'is-active': activeTab === 'journey' }">
        <YbsJourneyPanel
          :phase="journey.phase.value"
          :destination="journey.destination.value"
          :selecting-destination="journey.selectingDestination.value"
          :options="journey.options.value"
          :selected-option="journey.selectedOption.value"
          :options-error="journey.optionsError.value"
          :stops-view="journey.stopsView.value"
          :alert="journey.alert.value"
          :nearby-count="journey.nearbyStops.value.length"
          :user-status="userStatus"
          :user-position="userPosition"
          :locating="locating"
          @open-location="handleOpenLocation"
          @open-nearest="handleOpenNearest"
          @pick-destination="handlePickDestination"
          @cancel-destination="handleCancelDestination"
          @find-buses="journey.searchOptions(userPosition)"
          @start="handleStartNavigation"
        />
      </section>

      <section class="area area-bus" :class="{ 'is-active': activeTab === 'bus' }">
        <YbsCurrentLocation
          :route="route"
          :fix="busFix"
          :mode="busMode"
          :provider-status="busProviderStatus"
          :nearest-stop="nearestStop"
          :next-stop="nextStop"
          :distance-to-next-meters="distanceToNextMeters"
          :progress="busProgress"
          :is-stale="isStale"
          :paused="busPaused"
          :at-end="atEnd"
          :multiplier="busMultiplier"
          :live-available="liveAvailable"
          :error="busError"
          :user-status="userStatus"
          :user-position="userPosition"
          :locating="locating"
          :now="now"
          @start-simulation="startSimulation"
          @pause="pauseSimulation"
          @resume="resumeSimulation"
          @restart="restartSimulation"
          @stop="stopTracking"
          @set-multiplier="setMultiplier"
          @connect-live="connectLive"
          @toggle-user="handleToggleUserLocation"
        />
      </section>
    </main>
  </div>
</template>

<style scoped>
.ybs-app {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: 100dvh;
  overflow: hidden;
}

.ybs-body {
  display: grid;
  gap: 13px;
  padding: 13px 18px 18px;
  min-height: 0;
}

.panel-tabs {
  display: none;
  align-items: center;
  gap: 4px;
  padding: 5px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  box-shadow: var(--shadow-card);
  overflow-x: auto;
  scrollbar-width: none;
}

.panel-tabs::-webkit-scrollbar {
  display: none;
}

.panel-tabs__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: 1;
  min-width: max-content;
  height: 34px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ink-muted);
  font: inherit;
  font-size: 0.72rem;
  font-weight: 650;
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.panel-tabs__btn.is-active {
  background: linear-gradient(145deg, #12916f, var(--brand-strong));
  color: #fff;
  box-shadow: 0 6px 14px -8px rgba(14, 122, 95, 0.9);
}

.panel-tabs__count {
  display: grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: rgba(11, 28, 38, 0.08);
  color: inherit;
  font-size: 0.6rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.panel-tabs__btn.is-active .panel-tabs__count {
  background: rgba(255, 255, 255, 0.22);
}

.area {
  min-width: 0;
  min-height: 0;
}

.stops-shell {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.stops-switch {
  display: flex;
  gap: 4px;
  flex: none;
  padding: 3px;
  margin-bottom: 10px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--surface);
  box-shadow: var(--shadow-card);
}

.stops-switch__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: 1;
  height: 30px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--ink-muted);
  font: inherit;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.stops-switch__btn.is-active {
  background: var(--brand);
  color: #fff;
}

.stops-pane {
  display: none;
  flex: 1;
  min-height: 0;
}

.stops-pane.is-shown {
  display: flex;
}

.stops-pane > * {
  flex: 1;
  min-height: 0;
}

.area-map {
  position: relative;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: #dfe9e6;
  box-shadow: var(--shadow-card);
}

.map-overlay {
  position: absolute;
  inset: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 24px;
  background: rgba(244, 249, 248, 0.82);
  backdrop-filter: blur(3px);
  text-align: center;
}

.map-overlay p {
  max-width: 360px;
  margin: 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink-soft);
}

.map-overlay--error {
  background: rgba(254, 242, 242, 0.9);
}

.map-overlay--error p {
  color: #b91c1c;
}

.map-overlay__icon {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: #fee2e2;
  color: #b91c1c;
}

@media (min-width: 1240px) {
  .ybs-body {
    grid-template-columns: 336px minmax(0, 1fr) 356px;
    grid-template-rows: minmax(0, 1.2fr) minmax(0, 1fr);
    grid-template-areas:
      'selector map info'
      'stops map bus';
  }

  .panel-tabs {
    display: none;
  }

  .area-selector {
    grid-area: selector;
    display: flex;
    min-height: 0;
  }

  .area-stops {
    grid-area: stops;
    display: flex;
    min-height: 0;
    overflow: hidden;
  }

  .area-map {
    grid-area: map;
  }

  .area-info {
    grid-area: info;
    display: flex;
    min-height: 0;
  }

  .area-bus {
    grid-area: bus;
    display: flex;
    min-height: 0;
  }

  /* Once a journey is planned, it takes over the bus panel slot. */
  .area-journey {
    grid-area: bus;
    display: none;
    min-height: 0;
    overflow: hidden;
  }

  .ybs-body.has-journey .area-journey {
    display: flex;
  }

  .ybs-body.has-journey .area-bus {
    display: none;
  }

  .area-selector > *,
  .area-stops > *,
  .area-info > *,
  .area-bus > *,
  .area-journey > * {
    flex: 1;
    min-height: 0;
  }
}

/* Tablet / small desktop: map + one tabbed side panel. */
@media (min-width: 761px) and (max-width: 1239px) {
  .ybs-body {
    grid-template-columns: minmax(0, 1fr) 372px;
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-areas:
      'map tabs'
      'map panel';
  }

  .panel-tabs {
    display: flex;
    grid-area: tabs;
  }

  /* Compact icons in the slim top tab strip. */
  .panel-tabs__btn .ybs-icon {
    width: 14px;
    height: 14px;
    padding: 0;
    border-radius: 0;
  }

  .area-map {
    grid-area: map;
  }

  .area-selector,
  .area-stops,
  .area-info,
  .area-bus,
  .area-journey {
    grid-area: panel;
    display: none;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .area-selector.is-active,
  .area-info.is-active,
  .area-bus.is-active,
  .area-journey.is-active {
    display: block;
  }

  .area-stops.is-active {
    display: flex;
  }

  .area-stops.is-active > * {
    flex: 1;
    min-height: 0;
  }
}

/* Phones: app-style layout — map on top, content sheet, bottom tab bar. */
@media (max-width: 760px) {
  .ybs-body {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(190px, 40dvh) minmax(0, 1fr) auto;
    grid-template-areas:
      'map'
      'panel'
      'tabs';
    gap: 0;
    padding: 0;
  }

  .panel-tabs {
    display: flex;
    grid-area: tabs;
    flex: none;
    gap: 2px;
    padding: 5px 6px calc(5px + env(safe-area-inset-bottom));
    border: 0;
    border-top: 1px solid var(--border);
    border-radius: 0;
    background: rgba(255, 255, 255, 0.94);
    backdrop-filter: blur(14px);
    box-shadow: 0 -10px 26px -20px rgba(4, 20, 28, 0.55);
  }

  .panel-tabs__btn {
    position: relative;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    flex: 1;
    min-width: 0;
    height: 74px;
    padding: 0 2px;
    border-radius: 13px;
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.01em;
  }

  .panel-tabs__btn .ybs-icon {
    padding: 8px;
    border-radius: 999px;
    transition:
      background 0.18s ease,
      color 0.18s ease;
  }
  .panel-tabs__btn.is-active {
    background: transparent;
    color: var(--brand);
    box-shadow: none;
  }

  .panel-tabs__btn.is-active .ybs-icon {
    background: var(--brand-soft);
    color: var(--brand);
  }

  .panel-tabs__btn span:not([class]) {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .panel-tabs__count {
    position: absolute;
    top: 4px;
    left: calc(50% + 8px);
    min-width: 15px;
    height: 15px;
    padding: 0 4px;
    font-size: 0.52rem;
    background: linear-gradient(145deg, #12916f, var(--brand-strong));
    color: #fff;
  }

  .panel-tabs__btn.is-active .panel-tabs__count {
    background: linear-gradient(145deg, #12916f, var(--brand-strong));
  }

  .area-map {
    grid-area: map;
    border: 0;
    border-bottom: 1px solid var(--border);
    border-radius: 0;
    box-shadow: none;
  }

  .area-selector,
  .area-stops,
  .area-info,
  .area-bus,
  .area-journey {
    grid-area: panel;
    display: none;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 10px 10px 14px;
    background: var(--surface-app);
  }

  .area-selector.is-active,
  .area-info.is-active,
  .area-bus.is-active,
  .area-journey.is-active {
    display: block;
  }

  .area-stops.is-active {
    display: flex;
  }

  .area-stops.is-active > * {
    flex: 1;
    min-height: 0;
  }

  /* Gentle sheet slide-up when switching tabs. */
  .area.is-active {
    animation: sheet-up 0.22s ease;
  }

  @keyframes sheet-up {
    from {
      transform: translateY(16px);
      opacity: 0.55;
    }
    to {
      transform: translateY(0);
      opacity: 1;
    }
  }

  .map-overlay p {
    font-size: 0.75rem;
  }

  /* Tap the active tab again → sheet hides and the map takes the screen. */
  .ybs-body.is-sheet-collapsed {
    grid-template-rows: minmax(0, 1fr) auto;
    grid-template-areas:
      'map'
      'tabs';
  }

  .ybs-body.is-sheet-collapsed .area-selector,
  .ybs-body.is-sheet-collapsed .area-stops,
  .ybs-body.is-sheet-collapsed .area-info,
  .ybs-body.is-sheet-collapsed .area-bus,
  .ybs-body.is-sheet-collapsed .area-journey {
    display: none !important;
  }
}

/* Full-screen map mode — the map occupies the whole viewport until exited. */
.ybs-app.is-map-full {
  grid-template-rows: minmax(0, 1fr);
}

.ybs-app.is-map-full .app-header {
  display: none;
}

.ybs-app.is-map-full .ybs-body {
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  grid-template-areas: 'map';
  gap: 0;
  padding: 0;
}

.ybs-app.is-map-full .area-map {
  border: 0;
  border-radius: 0;
  box-shadow: none;
}

.ybs-app.is-map-full .panel-tabs,
.ybs-app.is-map-full .area-selector,
.ybs-app.is-map-full .area-stops,
.ybs-app.is-map-full .area-info,
.ybs-app.is-map-full .area-bus,
.ybs-app.is-map-full .area-journey {
  display: none !important;
}
</style>
