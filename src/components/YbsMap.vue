<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { BusFix, BusTrackingMode, LatLngTuple, YbsRoute, YbsStop } from '@/types/ybs'
import { useLocale } from '@/composables/useLocale'
import { createPathWalker } from '@/services/geoService'
import { escapeHtml, formatCoord, formatTimeOfDay } from '@/utils/format'
import { stopPrimaryName, stopSecondaryName } from '@/utils/stopNames'
import YbsIcon from './YbsIcon.vue'

const props = defineProps<{
  route: YbsRoute | null
  selectedStopSeq: number | null
  busFix: BusFix | null
  trackingMode: BusTrackingMode
  busStatusLabel: string
  userPosition: { lat: number; lng: number; accuracyMeters: number | null } | null
  locating: boolean
  focusUserRequest: number
  /** Destination stop chosen for a live journey. */
  destinationStop: YbsStop | null
  /** Rider position during an active journey (real GPS fix). */
  journeyPosition: { lat: number; lng: number; accuracyMeters?: number | null } | null
  /** Route path highlighted during the simulated ride. */
  journeyPath: LatLngTuple[] | null
  /** True while the next map tap should set the journey destination. */
  selectingDestination: boolean
  /** Keep the map centred on the simulated passenger. */
  followJourney: boolean
  /** Full-screen Google-Maps-style navigation mode. */
  navigationMode: boolean
  /** Walking leg: from the rider's position to the boarding stop. */
  walkPath: LatLngTuple[] | null
  /** Increment to re-center the camera after a manual drag. */
  recenterRequest: number
  /** Road-routed polyline returned by OSRM, used in place of straight lines. */
  streetGeometry: LatLngTuple[] | null
  /** Whether the OSRM fetch is still in progress. */
  streetGeometryLoading: boolean
  /** Whether the user has enabled the "follow streets" mode at all. */
  streetGeometryEnabled: boolean
  /** Whether the map currently occupies the whole screen. */
  fullscreen: boolean
}>()

const emit = defineEmits<{
  'select-stop': [seq: number, source: 'map' | 'list']
  'journey-destination': [stop: YbsStop]
  'locate-me': []
  'open-journey': []
  'toggle-streets': []
  'toggle-fullscreen': []
}>()

const { t, lang } = useLocale()

const YANGON_CENTER: LatLngTuple = [16.8409, 96.1735]
const ROUTE_COLOR = '#0e7490'
const ROUTE_CASING = '#083344'

const BUS_SVG =
  '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/></svg>'
const ARROW_SVG =
  '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>'
const USER_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="10" r="3"/><path d="M12 21c3.5-3.6 7-6.7 7-10.5a7 7 0 1 0-14 0C5 14.3 8.5 17.4 12 21Z"/></svg>'
const DEST_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/></svg>'
const RIDER_SVG =
  '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>'

const POPUP_OPTIONS: L.PopupOptions = {
  className: 'ybs-popup',
  maxWidth: 290,
  minWidth: 190,
  autoPanPadding: L.point(24, 24),
}

const mapEl = ref<HTMLDivElement | null>(null)
const tileFailed = ref(false)
const showLegend = ref(
  typeof window === 'undefined' ? true : window.matchMedia('(min-width: 900px)').matches,
)

let map: L.Map | null = null
let routeLayer: L.LayerGroup | null = null
let stopLayer: L.LayerGroup | null = null
let busLayer: L.LayerGroup | null = null
let userLayer: L.LayerGroup | null = null
let journeyLayer: L.LayerGroup | null = null
let resizeObserver: ResizeObserver | null = null

const stopMarkers = new Map<number, L.Marker | L.CircleMarker>()
let busMarker: L.Marker | null = null
let busAccuracyCircle: L.Circle | null = null
let userMarker: L.Marker | null = null
let userAccuracyCircle: L.Circle | null = null
let destinationMarker: L.Marker | null = null
let journeyMarker: L.Marker | null = null
let journeyPathLine: L.Polyline | null = null
let fittedRouteId: string | null = null
let appliedFocusToken = 0
let streetStatusChip: L.Marker | null = null

function isUsableStreetPath(
  candidate: LatLngTuple[] | null,
  fallback: LatLngTuple[],
): LatLngTuple[] | null {
  if (!candidate || candidate.length < 2) return null
  // A street-routed polyline will always be longer than the stop-to-stop path
  // because OSRM fills in intermediate road geometry. Use this as a sanity
  // check against a cache giving us back the input unchanged.
  if (fallback.length >= 2 && candidate.length < fallback.length * 1.05) return null
  // Tolerate (and drop) duplicate consecutive points — they can appear where
  // chunk geometries are stitched together — instead of rejecting the path.
  const cleaned: LatLngTuple[] = []
  for (const point of candidate) {
    const prev = cleaned[cleaned.length - 1]
    if (prev && Math.abs(prev[0] - point[0]) < 1e-7 && Math.abs(prev[1] - point[1]) < 1e-7) {
      continue
    }
    cleaned.push(point)
  }
  return cleaned.length >= 2 ? cleaned : null
}

function terminalIcon(kind: 'start' | 'end'): L.DivIcon {
  return L.divIcon({
    className: 'ybs-terminal-icon',
    html: `<div class="map-terminal map-terminal--${kind}"><span>${kind === 'start' ? 'A' : 'B'}</span></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -16],
  })
}

function busIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ybs-bus-icon',
    html: `<div class="map-bus"><span class="map-bus__halo"></span><span class="map-bus__heading">${ARROW_SVG}</span><span class="map-bus__body">${BUS_SVG}</span></div>`,
    iconSize: [42, 42],
    iconAnchor: [21, 21],
    popupAnchor: [0, -22],
  })
}

function arrowIcon(heading: number): L.DivIcon {
  return L.divIcon({
    className: 'ybs-arrow-icon',
    html: `<div class="map-arrow" style="transform: rotate(${heading}deg)">${ARROW_SVG}</div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  })
}

function userIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ybs-user-icon',
    html: `<div class="map-user"><span class="map-user__pulse"></span><span class="map-user__dot">${USER_SVG}</span></div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -16],
  })
}

function destinationIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ybs-destination-icon',
    html: `<div class="map-destination"><span class="map-destination__pulse"></span><span class="map-destination__flag">${DEST_SVG}</span></div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
  })
}

function riderIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ybs-rider-icon',
    html: `<div class="map-rider"><span class="map-rider__pulse"></span><span class="map-rider__dot">${RIDER_SVG}</span></div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
    popupAnchor: [0, -18],
  })
}

function primaryName(stop: YbsStop): string {
  return stopPrimaryName(stop, lang.value) || t('names.unnamedStop')
}

function stopPopupHtml(stop: YbsStop, route: YbsRoute): string {
  const primary = primaryName(stop)
  const secondary = stopSecondaryName(stop, lang.value)
  const isStart = stop.seq === route.start.seq
  const isDestination = stop.seq === route.destination.seq
  const badgeClass = isStart ? 'start' : isDestination ? 'end' : 'stop'
  const terminalLabel = isStart
    ? t('stops.startBadge')
    : isDestination
      ? route.isLoop
        ? t('stops.destinationBadge')
        : t('stops.endBadge')
      : ''

  return `
    <div class="popup">
      <div class="popup__head">
        <span class="popup__badge popup__badge--${badgeClass}">${stop.seq}</span>
        <div class="popup__titles">
          <p class="popup__title" lang="${lang.value}">${escapeHtml(primary)}</p>
          ${
            secondary
              ? `<p class="popup__alt" lang="${lang.value === 'my' ? 'en' : 'my'}">${escapeHtml(secondary)}</p>`
              : ''
          }
        </div>
      </div>
      <p class="popup__meta">${escapeHtml(
        t('map.stopPopupSequence', { n: stop.seq, total: route.stops.length }),
      )}${terminalLabel ? ` · <strong>${escapeHtml(terminalLabel)}</strong>` : ''}</p>
      ${stop.road ? `<p class="popup__meta">${escapeHtml(stop.road)}</p>` : ''}
      <p class="popup__coords">${formatCoord(stop.lat)}, ${formatCoord(stop.lng)}</p>
    </div>
  `
}

function busPopupHtml(fix: BusFix): string {
  return `
    <div class="popup">
      <div class="popup__head">
        <span class="popup__badge popup__badge--bus">${BUS_SVG}</span>
        <div class="popup__titles">
          <p class="popup__title">${escapeHtml(props.busStatusLabel)}</p>
          <p class="popup__alt">${escapeHtml(
            fix.source === 'simulated' ? t('bus.sourceSimulated') : t('bus.sourceLive'),
          )}</p>
        </div>
      </div>
      <p class="popup__meta">${escapeHtml(t('bus.updated', { time: formatTimeOfDay(fix.timestamp) }))}</p>
      <p class="popup__coords">${formatCoord(fix.lat)}, ${formatCoord(fix.lng)}</p>
    </div>
  `
}

function userPopupHtml(): string {
  const position = props.userPosition
  if (!position) return ''
  const accuracy =
    position.accuracyMeters !== null
      ? `<p class="popup__meta">${escapeHtml(
          t('bus.accuracy', { value: `${Math.round(position.accuracyMeters)} m` }),
        )}</p>`
      : ''
  return `
    <div class="popup">
      <div class="popup__head">
        <span class="popup__badge popup__badge--user">${USER_SVG}</span>
        <div class="popup__titles">
          <p class="popup__title">${escapeHtml(t('map.youPopupTitle'))}</p>
        </div>
      </div>
      ${accuracy}
      <p class="popup__coords">${formatCoord(position.lat)}, ${formatCoord(position.lng)}</p>
    </div>
  `
}

function fitRoute(): void {
  if (!map || !props.route) return
  map.fitBounds(L.latLngBounds(props.route.bounds), {
    paddingTopLeft: [48, 48],
    paddingBottomRight: [48, 48],
    maxZoom: 15,
    animate: true,
    duration: 0.6,
  })
}

function focusStop(seq: number): void {
  if (!map || !props.route) return
  const stop = props.route.stops.find((item) => item.seq === seq)
  if (!stop) return

  map.flyTo([stop.lat, stop.lng], Math.max(map.getZoom(), 15), { duration: 0.7 })
  stopMarkers.get(seq)?.openPopup()
}

function updateSelectionStyles(): void {
  for (const [seq, marker] of stopMarkers) {
    const selected = seq === props.selectedStopSeq
    if (marker instanceof L.CircleMarker) {
      marker.setStyle(
        selected
          ? { radius: 8, fillColor: '#f59e0b', color: '#0b1c26', weight: 3 }
          : { radius: 5, fillColor: ROUTE_COLOR, color: '#ffffff', weight: 2 },
      )
      if (selected) marker.bringToFront()
    } else {
      marker.getElement()?.classList.toggle('is-selected', selected)
    }
  }
}

function refreshPopups(): void {
  if (!props.route) return
  for (const stop of props.route.stops) {
    const marker = stopMarkers.get(stop.seq)
    if (!marker) continue
    marker.setPopupContent(stopPopupHtml(stop, props.route))
    marker.setTooltipContent(escapeHtml(primaryName(stop)))
  }
  if (busMarker && props.busFix) busMarker.setPopupContent(busPopupHtml(props.busFix))
  if (userMarker && props.userPosition) userMarker.setPopupContent(userPopupHtml())
}

function renderRoute(): void {
  if (!map || !routeLayer || !stopLayer) return

  routeLayer.clearLayers()
  stopLayer.clearLayers()
  stopMarkers.clear()

  const route = props.route
  if (!route) {
    fittedRouteId = null
    map.setView(YANGON_CENTER, 12)
    return
  }

  const streetPath = isUsableStreetPath(props.streetGeometry, route.path)
  const latlngs = (streetPath ?? route.path).map(([lat, lng]) => L.latLng(lat, lng))

  L.polyline(latlngs, {
    color: ROUTE_CASING,
    weight: 10,
    opacity: 0.28,
    lineCap: 'round',
    lineJoin: 'round',
    interactive: false,
  }).addTo(routeLayer)

  L.polyline(latlngs, {
    color: ROUTE_COLOR,
    weight: streetPath ? 5.5 : 5,
    opacity: 0.95,
    lineCap: 'round',
    lineJoin: 'round',
    interactive: false,
  }).addTo(routeLayer)

  const walker = createPathWalker(route.path)
  if (walker.totalMeters > 0) {
    const arrowCount = Math.min(8, Math.max(3, Math.round(route.distanceMeters / 3500)))
    for (let index = 1; index <= arrowCount; index += 1) {
      const distance = (walker.totalMeters * index) / (arrowCount + 1)
      const point = walker.pointAt(distance)
      L.marker([point.lat, point.lng], {
        icon: arrowIcon(point.heading),
        interactive: false,
        keyboard: false,
        zIndexOffset: -100,
      }).addTo(routeLayer)
    }
  }

  for (const stop of route.stops) {
    const isStart = stop.seq === route.start.seq
    const isDestination = stop.seq === route.destination.seq
    let marker: L.Marker | L.CircleMarker

    if (isStart || isDestination) {
      marker = L.marker([stop.lat, stop.lng], {
        icon: terminalIcon(isStart ? 'start' : 'end'),
        zIndexOffset: 500,
        riseOnHover: true,
        title: primaryName(stop),
      })
    } else {
      marker = L.circleMarker([stop.lat, stop.lng], {
        radius: 5,
        color: '#ffffff',
        weight: 2,
        fillColor: ROUTE_COLOR,
        fillOpacity: 1,
        bubblingMouseEvents: false,
      })
    }

    marker.bindPopup(stopPopupHtml(stop, route), POPUP_OPTIONS)
    marker.bindTooltip(escapeHtml(primaryName(stop)), {
      direction: 'top',
      offset: L.point(0, isStart || isDestination ? -16 : -7),
      className: 'ybs-stop-tooltip',
      opacity: 1,
    })
    marker.on('click', () => {
      if (props.selectingDestination) {
        emit('journey-destination', stop)
        return
      }
      emit('select-stop', stop.seq, 'map')
    })
    marker.addTo(stopLayer)
    stopMarkers.set(stop.seq, marker)
  }

  if (fittedRouteId !== route.id) {
    fitRoute()
    fittedRouteId = route.id
  }

  renderStreetStatusChip()

  updateSelectionStyles()
}

function renderStreetStatusChip(): void {
  if (!map) return
  streetStatusChip?.remove()
  streetStatusChip = null

  const route = props.route
  if (!route) return

  if (!props.streetGeometryEnabled) {
    return
  }

  const hasStreet = isUsableStreetPath(props.streetGeometry, route.path) !== null
  const label = hasStreet
    ? t('map.streetsOn')
    : props.streetGeometryLoading
      ? t('map.streetsLoading')
      : t('map.streetsFallback')

  const icon = L.divIcon({
    className: 'ybs-street-chip',
    html: `<div class="map-street-chip ${hasStreet ? 'is-on' : props.streetGeometryLoading ? 'is-loading' : 'is-fallback'}">
        <span class="map-street-chip__dot" aria-hidden="true"></span>
        <span class="map-street-chip__text">${escapeHtml(label)}</span>
      </div>`,
    iconSize: [170, 28],
    iconAnchor: [85, 14],
  })

  // Anchor the chip to the centre of the topmost stop so it tracks the route.
  const anchorIdx = Math.min(route.stops.length - 1, Math.floor(route.stops.length / 2))
  const anchor = route.stops[anchorIdx] ?? route.start
  streetStatusChip = L.marker([anchor.lat, anchor.lng], {
    icon,
    interactive: false,
    keyboard: false,
    zIndexOffset: -50,
  })
  streetStatusChip.addTo(routeLayer ?? map)
}

function renderBus(): void {
  if (!map || !busLayer) return

  const fix = props.busFix
  if (!fix) {
    busMarker?.remove()
    busMarker = null
    busAccuracyCircle?.remove()
    busAccuracyCircle = null
    return
  }

  const position: L.LatLngExpression = [fix.lat, fix.lng]

  if (!busMarker) {
    busMarker = L.marker(position, {
      icon: busIcon(),
      zIndexOffset: 1200,
      riseOnHover: true,
      keyboard: false,
      title: props.busStatusLabel,
    })
    busMarker.bindPopup(busPopupHtml(fix), POPUP_OPTIONS)
    busMarker.addTo(busLayer)
  } else {
    busMarker.setLatLng(position)
    busMarker.setPopupContent(busPopupHtml(fix))
  }

  const element = busMarker.getElement()
  if (element) {
    element.classList.toggle('is-simulated', props.trackingMode === 'simulated')
    element.classList.toggle('is-live', props.trackingMode === 'live')
    const heading = element.querySelector<HTMLElement>('.map-bus__heading')
    if (heading && fix.heading !== null) {
      heading.style.transform = `rotate(${fix.heading}deg)`
    }
  }

  if (fix.accuracyMeters !== null && fix.accuracyMeters > 5) {
    const radius = Math.min(600, Math.max(10, fix.accuracyMeters))
    if (!busAccuracyCircle) {
      busAccuracyCircle = L.circle(position, {
        radius,
        color: '#d97706',
        weight: 1,
        opacity: 0.55,
        fillColor: '#f59e0b',
        fillOpacity: 0.08,
        interactive: false,
      }).addTo(map)
    } else {
      busAccuracyCircle.setLatLng(position)
      busAccuracyCircle.setRadius(radius)
    }
  } else {
    busAccuracyCircle?.remove()
    busAccuracyCircle = null
  }
}

function renderUser(): void {
  if (!map || !userLayer) return

  const position = props.userPosition
  if (!position) {
    userMarker?.remove()
    userMarker = null
    userAccuracyCircle?.remove()
    userAccuracyCircle = null
    return
  }

  const latlng: L.LatLngExpression = [position.lat, position.lng]

  if (!userMarker) {
    userMarker = L.marker(latlng, {
      icon: userIcon(),
      zIndexOffset: 950,
      keyboard: false,
      title: t('map.youPopupTitle'),
    })
    userMarker.bindPopup(userPopupHtml(), POPUP_OPTIONS)
    userMarker.addTo(userLayer)
  } else {
    userMarker.setLatLng(latlng)
    userMarker.setPopupContent(userPopupHtml())
  }

  const radius = Math.min(2000, Math.max(15, position.accuracyMeters ?? 40))
  if (!userAccuracyCircle) {
    userAccuracyCircle = L.circle(latlng, {
      radius,
      color: '#2563eb',
      weight: 1,
      opacity: 0.4,
      fillColor: '#3b82f6',
      fillOpacity: 0.1,
      interactive: false,
    }).addTo(userLayer)
  } else {
    userAccuracyCircle.setLatLng(latlng)
    userAccuracyCircle.setRadius(radius)
  }
}

function destinationPopupHtml(stop: YbsStop): string {
  const primary = primaryName(stop)
  const secondary = stopSecondaryName(stop, lang.value)
  return `
    <div class="popup">
      <div class="popup__head">
        <span class="popup__badge popup__badge--dest">${DEST_SVG}</span>
        <div class="popup__titles">
          <p class="popup__title" lang="${lang.value}">${escapeHtml(primary)}</p>
          ${
            secondary
              ? `<p class="popup__alt" lang="${lang.value === 'my' ? 'en' : 'my'}">${escapeHtml(secondary)}</p>`
              : ''
          }
        </div>
      </div>
      <p class="popup__meta">${escapeHtml(t('journey.destination'))}</p>
      <p class="popup__coords">${formatCoord(stop.lat)}, ${formatCoord(stop.lng)}</p>
    </div>
  `
}

function renderDestination(): void {
  if (!map || !journeyLayer) return

  const stop = props.destinationStop
  if (!stop) {
    destinationMarker?.remove()
    destinationMarker = null
    return
  }

  const latlng: L.LatLngExpression = [stop.lat, stop.lng]
  if (!destinationMarker) {
    destinationMarker = L.marker(latlng, {
      icon: destinationIcon(),
      zIndexOffset: 1250,
      riseOnHover: true,
      keyboard: false,
      title: t('journey.destination'),
    })
    destinationMarker.bindPopup(destinationPopupHtml(stop), POPUP_OPTIONS)
    destinationMarker.addTo(journeyLayer)
  } else {
    destinationMarker.setLatLng(latlng)
    destinationMarker.setPopupContent(destinationPopupHtml(stop))
  }
}

function renderJourney(): void {
  if (!map || !journeyLayer) return

  const path = props.journeyPath
  if (!path || path.length < 2) {
    journeyPathLine?.remove()
    journeyPathLine = null
  } else {
    const latlngs = path.map(([lat, lng]) => L.latLng(lat, lng))
    if (!journeyPathLine) {
      journeyPathLine = L.polyline(latlngs, {
        color: '#7c3aed',
        weight: 7,
        opacity: 0.55,
        lineCap: 'round',
        lineJoin: 'round',
        dashArray: '1 10',
        interactive: false,
      })
      journeyPathLine.addTo(journeyLayer)
    } else {
      journeyPathLine.setLatLngs(latlngs)
    }
  }

  const position = props.journeyPosition
  if (!position) {
    journeyMarker?.remove()
    journeyMarker = null
    return
  }

  const latlng: L.LatLngExpression = [position.lat, position.lng]
  if (!journeyMarker) {
    journeyMarker = L.marker(latlng, {
      icon: riderIcon(),
      zIndexOffset: 1300,
      keyboard: false,
      title: t('journey.title'),
    })
    journeyMarker.addTo(journeyLayer)
  } else {
    journeyMarker.setLatLng(latlng)
  }

  if (props.followJourney && journeyMarker && !props.navigationMode) {
    map.panTo(latlng, { animate: true, duration: 0.45 })
  }

  renderWalkPath()
}

let walkPathLine: L.Polyline | null = null

function renderWalkPath(): void {
  if (!map || !journeyLayer) return

  const walk = props.navigationMode ? props.walkPath : null
  if (!walk || walk.length < 2) {
    walkPathLine?.remove()
    walkPathLine = null
    return
  }

  const latlngs = walk.map(([lat, lng]) => L.latLng(lat, lng))
  if (!walkPathLine) {
    walkPathLine = L.polyline(latlngs, {
      color: '#2563eb',
      weight: 5,
      opacity: 0.75,
      lineCap: 'round',
      lineJoin: 'round',
      dashArray: '8 10',
      interactive: false,
    })
    walkPathLine.addTo(journeyLayer)
  } else {
    walkPathLine.setLatLngs(latlngs)
  }
}

/* ---------- Navigation camera: follow, drag-to-disengage, recenter ---------- */

let navigationFollow = true
let appliedRecenterToken = 0

function navigationCenterOffset(): L.Point {
  // Keep the rider in the lower third so more route is visible ahead.
  if (!map) return L.point(0, 0)
  const size = map.getSize()
  return L.point(0, Math.round(size.y * 0.18))
}

/**
 * Leaflet has no panTo offset, so shift the centre down-screen: the target
 * latlng ends up lower in the viewport, revealing more of the route ahead.
 */
function centerWithOffset(target: L.LatLng): L.LatLng {
  if (!map) return target
  const offset = navigationCenterOffset()
  if (offset.y === 0) return target
  // Convert the pixel offset to degrees at the current zoom level.
  const zoom = map.getZoom()
  const worldSize = 256 * 2 ** zoom
  const degPerPx = 360 / worldSize
  return L.latLng(
    target.lat - offset.y * degPerPx,
    target.lng + offset.x * degPerPx,
  )
}

function followNavigation(): void {
  if (!map || !props.navigationMode || !navigationFollow) return
  const pos = props.journeyPosition ?? props.userPosition
  if (!pos) return
  map.setView(centerWithOffset(L.latLng(pos.lat, pos.lng)), map.getZoom(), {
    animate: true,
    duration: 0.6,
  })
}

function handleRecenter(): void {
  navigationFollow = true
  followNavigation()
}

function maybeFocusUser(): void {
  if (!map || !props.userPosition) return
  if (props.focusUserRequest <= appliedFocusToken) return
  appliedFocusToken = props.focusUserRequest
  map.flyTo([props.userPosition.lat, props.userPosition.lng], 15, { duration: 0.8 })
  // "Open current location": show the coordinate popup once the flight lands.
  map.once('moveend', () => {
    userMarker?.openPopup()
  })
}

onMounted(() => {
  if (!mapEl.value) return

  map = L.map(mapEl.value, {
    zoomControl: false,
    minZoom: 10,
    maxZoom: 19,
    preferCanvas: true,
    worldCopyJump: true,
  })
  map.setView(YANGON_CENTER, 12)

  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
  })
  tiles.on('tileerror', () => {
    tileFailed.value = true
  })
  tiles.on('tileload', () => {
    tileFailed.value = false
  })
  tiles.addTo(map)

  map.attributionControl.addAttribution(
    'Route data: <a href="https://github.com/hidecard/YBS-Bus-Data" target="_blank" rel="noopener">YBS-Bus-Data</a>',
  )

  map.on('dragstart', () => {
    // Manual map movement temporarily disengages navigation following.
    navigationFollow = false
  })

  L.control.zoom({ position: 'bottomright' }).addTo(map)
  L.control.scale({ position: 'bottomleft', imperial: false, maxWidth: 120 }).addTo(map)

  routeLayer = L.layerGroup().addTo(map)
  stopLayer = L.layerGroup().addTo(map)
  busLayer = L.layerGroup().addTo(map)
  userLayer = L.layerGroup().addTo(map)
  journeyLayer = L.layerGroup().addTo(map)

  renderDestination()
  renderJourney()

  resizeObserver = new ResizeObserver(() => {
    map?.invalidateSize()
  })
  resizeObserver.observe(mapEl.value)

  renderRoute()
  renderBus()
  renderUser()
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
  stopMarkers.clear()
  busMarker = null
  busAccuracyCircle = null
  userMarker = null
  userAccuracyCircle = null
  destinationMarker = null
  journeyMarker = null
  journeyPathLine = null
  streetStatusChip?.remove()
  streetStatusChip = null
  map?.remove()
  map = null
  routeLayer = null
  stopLayer = null
  busLayer = null
  userLayer = null
  journeyLayer = null
})

watch(
  () => props.route,
  () => {
    renderRoute()
  },
)
watch(
  () => [props.streetGeometry, props.streetGeometryEnabled, props.streetGeometryLoading] as const,
  () => {
    if (props.route) {
      renderRoute()
    }
  },
)
watch(
  () => props.selectedStopSeq,
  () => {
    updateSelectionStyles()
  },
)
watch(
  () => props.busFix,
  () => {
    renderBus()
  },
)
watch(
  () => props.trackingMode,
  () => {
    renderBus()
  },
)
watch(
  () => props.userPosition,
  () => {
    renderUser()
    maybeFocusUser()
  },
)
watch(
  () => props.destinationStop,
  () => {
    renderDestination()
  },
)
watch(
  () => [props.journeyPosition, props.journeyPath, props.followJourney, props.walkPath] as const,
  () => {
    renderJourney()
    if (props.navigationMode) followNavigation()
  },
)
watch(
  () => props.navigationMode,
  (on) => {
    if (on) {
      navigationFollow = true
      // Zoom in a little for a navigation view, then follow.
      map?.setZoom(Math.max(map.getZoom(), 16))
      followNavigation()
    } else {
      walkPathLine?.remove()
      walkPathLine = null
    }
  },
)
watch(
  () => props.recenterRequest,
  () => {
    handleRecenter()
  },
)
watch(
  () => lang,
  () => {
    if (props.destinationStop) renderDestination()
  },
)
watch(
  () => props.focusUserRequest,
  () => {
    maybeFocusUser()
  },
)
watch(lang, () => {
  refreshPopups()
})

watch(
  () => props.fullscreen,
  () => {
    // The container size changes with the layout; let Leaflet re-measure.
    window.setTimeout(() => map?.invalidateSize(), 90)
    window.setTimeout(() => map?.invalidateSize(), 350)
  },
)

defineExpose({ focusStop, fitRoute })
</script>

<template>
  <div class="map-shell">
    <div
      ref="mapEl"
      class="map-canvas"
      :class="{ 'is-picking': selectingDestination }"
      role="application"
      aria-label="YBS route map"
    />

    <div class="map-actions">
      <button
        type="button"
        class="map-btn"
        :title="t('map.fitRoute')"
        :aria-label="t('map.fitRoute')"
        @click="fitRoute"
      >
        <YbsIcon name="navigation" :size="19" />
        <span>{{ t('map.fitRoute') }}</span>
      </button>
      <button
        type="button"
        class="map-btn"
        :title="t('map.myLocation')"
        :aria-label="t('map.myLocation')"
        :disabled="locating"
        @click="emit('locate-me')"
      >
        <span v-if="locating" class="spinner spinner--sm" />
        <YbsIcon v-else name="crosshair" :size="19" />
        <span>{{ t('map.myLocation') }}</span>
      </button>
      <button
        type="button"
        class="map-btn"
        :title="t('tabs.journey')"
        :aria-label="t('tabs.journey')"
        @click="emit('open-journey')"
      >
        <YbsIcon name="navigation" :size="19" />
        <span>{{ t('tabs.journey') }}</span>
      </button>
      <button
        type="button"
        class="map-btn map-btn--stacked"
        :class="{ 'is-on': streetGeometryEnabled }"
        :title="t('map.streetsToggle')"
        :aria-label="t('map.streetsToggle')"
        :aria-pressed="streetGeometryEnabled"
        @click="emit('toggle-streets')"
      >
        <YbsIcon name="route" :size="18" />
        <span>{{ t('map.streetsToggle') }}</span>
      </button>
      <button
        type="button"
        class="map-btn"
        :title="fullscreen ? t('map.exitFullscreen') : t('map.fullscreen')"
        :aria-label="fullscreen ? t('map.exitFullscreen') : t('map.fullscreen')"
        :aria-pressed="fullscreen"
        @click="emit('toggle-fullscreen')"
      >
        <YbsIcon :name="fullscreen ? 'exit-fullscreen' : 'maximize'" :size="19" />
        <span>{{ fullscreen ? t('map.exitFullscreen') : t('map.fullscreen') }}</span>
      </button>
    </div>

    <div class="map-legend" :class="{ 'is-collapsed': !showLegend }">
      <button
        type="button"
        class="map-legend__toggle"
        :aria-expanded="showLegend"
        :aria-label="t('map.legend')"
        @click="showLegend = !showLegend"
      >
        <YbsIcon name="layers" :size="14" />
        <span>{{ t('map.legend') }}</span>
      </button>
      <ul v-if="showLegend" class="map-legend__list">
        <li>
          <span class="legend-marker legend-marker--start">A</span>
          {{ t('map.legendStart') }}
        </li>
        <li>
          <span class="legend-marker legend-marker--end">B</span>
          {{ route?.isLoop ? t('stops.destinationBadge') : t('map.legendEnd') }}
        </li>
        <li>
          <span class="legend-marker legend-marker--stop" />
          {{ t('map.legendStop') }}
        </li>
        <li>
          <span class="legend-marker legend-marker--bus">
            <YbsIcon name="bus" :size="10" :stroke-width="2.2" />
          </span>
          {{ t('map.legendBus') }}
        </li>
        <li>
          <span class="legend-marker legend-marker--you" />
          {{ t('map.legendYou') }}
        </li>
      </ul>
    </div>

    <div v-if="selectingDestination" class="map-destination-hint" role="status">
      <YbsIcon name="map-pin" :size="14" />
      <span>{{ t('journey.pickDestination') }}</span>
    </div>

    <p v-if="tileFailed" class="map-notice">
      <YbsIcon name="alert-triangle" :size="14" />
      {{ t('map.tileError') }}
    </p>

    <div v-if="!route" class="map-empty">
      <div class="map-empty__icon">
        <YbsIcon name="route" :size="26" />
      </div>
      <h3>{{ t('map.emptyTitle') }}</h3>
      <p>{{ t('map.emptyBody') }}</p>
    </div>
  </div>
</template>

<style scoped>
.map-shell {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 240px;
  background: #dfe9e6;
}

.map-canvas {
  position: absolute;
  inset: 0;
  z-index: 0;
  font-family: var(--font-sans);
}

.map-actions {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 900;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.map-btn {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  height: 42px;
  padding: 0 14px;
  border: 1px solid rgba(11, 28, 38, 0.08);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.94);
  color: var(--ink);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 650;
  cursor: pointer;
  box-shadow: 0 6px 18px -10px rgba(11, 28, 38, 0.5);
  backdrop-filter: blur(6px);
  transition:
    background 0.15s ease,
    transform 0.15s ease;
}

.map-btn.is-on {
  border-color: rgba(14, 122, 95, 0.35);
  background: var(--brand-soft);
  color: var(--brand-strong);
}

.map-btn:hover:not(:disabled) {
  background: #fff;
  transform: translateY(-1px);
}

.map-btn:disabled {
  opacity: 0.6;
  cursor: progress;
}

.map-legend {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 900;
  max-width: 190px;
  padding: 8px;
  border: 1px solid rgba(11, 28, 38, 0.08);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.94);
  box-shadow: 0 6px 18px -10px rgba(11, 28, 38, 0.5);
  backdrop-filter: blur(6px);
}

.map-legend.is-collapsed {
  padding: 4px;
}

.map-legend__toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 3px 5px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-soft);
  font: inherit;
  font-size: 0.68rem;
  font-weight: 650;
  cursor: pointer;
}

.map-legend__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 7px 0 1px;
  padding: 0 5px;
  list-style: none;
}

.map-legend__list li {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.68rem;
  color: var(--ink-soft);
  white-space: nowrap;
}

.legend-marker {
  display: grid;
  place-items: center;
  width: 14px;
  height: 14px;
  flex: none;
  font-size: 0.5rem;
  font-weight: 700;
  color: #fff;
}

.legend-marker--start,
.legend-marker--end {
  border-radius: 50%;
  border: 2px solid #fff;
  box-shadow: 0 0 0 1px rgba(11, 28, 38, 0.16);
}

.legend-marker--start {
  background: var(--success);
}

.legend-marker--end {
  background: var(--danger);
}

.legend-marker--stop {
  width: 10px;
  height: 10px;
  margin: 0 2px;
  border: 2px solid #fff;
  border-radius: 50%;
  background: var(--route);
  box-shadow: 0 0 0 1px var(--route);
}

.legend-marker--bus {
  border-radius: 50%;
  background: var(--accent);
  color: #3b2503;
}

.legend-marker--you {
  width: 11px;
  height: 11px;
  margin: 0 1px;
  border: 2px solid #fff;
  border-radius: 50%;
  background: var(--info);
  box-shadow: 0 0 0 1px var(--info);
}

.map-notice {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 940;
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 7px 11px;
  border-radius: 9px;
  background: rgba(254, 243, 199, 0.97);
  color: #7c4a03;
  font-size: 0.7rem;
  font-weight: 600;
  box-shadow: 0 6px 18px -10px rgba(11, 28, 38, 0.5);
}

.map-empty {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 800;
  width: min(320px, calc(100% - 48px));
  padding: 22px 20px;
  border: 1px solid rgba(11, 28, 38, 0.08);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.94);
  text-align: center;
  transform: translate(-50%, -50%);
  box-shadow: var(--shadow-float);
  backdrop-filter: blur(8px);
}

.map-empty__icon {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  margin: 0 auto 10px;
  border-radius: 16px;
  background: var(--brand-soft);
  color: var(--brand);
}

.map-empty h3 {
  margin: 0 0 5px;
  font-size: 0.95rem;
  font-weight: 700;
}

.map-empty p {
  margin: 0;
  font-size: 0.76rem;
  line-height: 1.6;
  color: var(--ink-muted);
}

/* Leaflet-injected DOM needs :deep() to pierce the scoped boundary. */
.map-shell :deep(.leaflet-container) {
  background: #dfe9e6;
  font-family: var(--font-sans);
}

.map-shell :deep(.leaflet-control-zoom) {
  margin: 0 12px 44px 0 !important;
  border: 0 !important;
  border-radius: 10px;
  overflow: hidden;
  box-shadow: 0 6px 18px -10px rgba(11, 28, 38, 0.5) !important;
}

.map-shell :deep(.leaflet-control-zoom a) {
  width: 34px;
  height: 34px;
  line-height: 32px;
  border-bottom-color: var(--border) !important;
  background: rgba(255, 255, 255, 0.95);
  color: var(--ink);
  font-size: 18px;
}

.map-shell :deep(.leaflet-control-zoom a:hover) {
  background: #fff;
}

.map-shell :deep(.leaflet-control-attribution) {
  border-radius: 6px 0 0 0;
  background: rgba(255, 255, 255, 0.82);
  font-size: 9px;
  color: #5b7078;
}

.map-shell :deep(.leaflet-control-attribution a) {
  color: var(--brand);
}

.map-shell :deep(.leaflet-control-scale-line) {
  border-color: rgba(11, 28, 38, 0.4);
  background: rgba(255, 255, 255, 0.75);
  color: var(--ink-soft);
  font-size: 9px;
}

.map-shell :deep(.leaflet-popup-content-wrapper) {
  border-radius: 14px;
  box-shadow: 0 14px 38px -16px rgba(11, 28, 38, 0.55);
  border: 1px solid rgba(11, 28, 38, 0.06);
}

.map-shell :deep(.leaflet-popup-content) {
  margin: 12px 14px;
  font-family: var(--font-sans);
  line-height: 1.5;
}

.map-shell :deep(.leaflet-popup-tip) {
  box-shadow: 0 8px 16px -12px rgba(11, 28, 38, 0.4);
}

.map-shell :deep(.ybs-stop-tooltip) {
  padding: 5px 9px;
  border: 0;
  border-radius: 8px;
  background: rgba(11, 28, 38, 0.92);
  color: #f2fbf9;
  font-family: var(--font-sans);
  font-size: 11px;
  font-weight: 600;
  box-shadow: 0 6px 16px -10px rgba(0, 0, 0, 0.8);
}

.map-shell :deep(.ybs-stop-tooltip::before) {
  border-top-color: rgba(11, 28, 38, 0.92);
}

.map-shell :deep(.ybs-terminal-icon),
.map-shell :deep(.ybs-bus-icon),
.map-shell :deep(.ybs-user-icon),
.map-shell :deep(.ybs-arrow-icon),
.map-shell :deep(.ybs-destination-icon),
.map-shell :deep(.ybs-rider-icon) {
  background: transparent;
  border: 0;
}

.map-shell :deep(.map-destination) {
  position: relative;
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
}

.map-shell :deep(.map-destination__pulse) {
  position: absolute;
  inset: 5px;
  border-radius: 50%;
  background: rgba(225, 29, 72, 0.32);
  animation: user-pulse 2s ease-out infinite;
}

.map-shell :deep(.map-destination__flag) {
  position: relative;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 3px solid #fff;
  border-radius: 50%;
  background: linear-gradient(150deg, #fb7185, #be123c);
  color: #fff;
  box-shadow: 0 5px 14px -6px rgba(11, 28, 38, 0.7);
}

.map-shell :deep(.map-rider) {
  position: relative;
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
}

.map-shell :deep(.map-rider__pulse) {
  position: absolute;
  inset: 5px;
  border-radius: 50%;
  background: rgba(124, 58, 237, 0.32);
  animation: user-pulse 2s ease-out infinite;
}

.map-shell :deep(.map-rider__dot) {
  position: relative;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 3px solid #fff;
  border-radius: 50%;
  background: linear-gradient(150deg, #a78bfa, #7c3aed);
  color: #fff;
  box-shadow: 0 5px 14px -6px rgba(11, 28, 38, 0.7);
}

.map-shell :deep(.popup__badge--dest) {
  background: #ffe4e6;
  color: #be123c;
}

.map-destination-hint {
  position: absolute;
  bottom: 14px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 940;
  display: flex;
  align-items: center;
  gap: 7px;
  max-width: calc(100% - 32px);
  margin: 0;
  padding: 9px 14px;
  border-radius: 999px;
  background: rgba(11, 28, 38, 0.92);
  color: #f2fbf9;
  font-size: 0.74rem;
  font-weight: 650;
  line-height: 1.4;
  text-align: center;
  box-shadow: 0 10px 26px -14px rgba(4, 20, 28, 0.8);
}

.map-canvas.is-picking {
  cursor: crosshair;
}

.map-shell :deep(.map-terminal) {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 3px solid #fff;
  border-radius: 50%;
  color: #fff;
  font-family: var(--font-sans);
  font-size: 11px;
  font-weight: 800;
  box-shadow: 0 6px 16px -6px rgba(11, 28, 38, 0.6);
  transition: transform 0.16s ease;
}

.map-shell :deep(.map-terminal--start) {
  background: linear-gradient(150deg, #10b981, #047857);
}

.map-shell :deep(.map-terminal--end) {
  background: linear-gradient(150deg, #f43f5e, #be123c);
}

.map-shell :deep(.ybs-terminal-icon.is-selected .map-terminal) {
  transform: scale(1.18);
  box-shadow:
    0 0 0 5px rgba(245, 158, 11, 0.32),
    0 8px 20px -6px rgba(11, 28, 38, 0.65);
}

.map-shell :deep(.map-bus) {
  position: relative;
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
}

.map-shell :deep(.map-bus__halo) {
  position: absolute;
  inset: 5px;
  border-radius: 50%;
  background: rgba(245, 158, 11, 0.28);
  animation: bus-halo 2.2s ease-out infinite;
}

.map-shell :deep(.map-bus__body) {
  position: relative;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 3px solid #fff;
  border-radius: 50%;
  background: linear-gradient(150deg, #fbbf24, #f59e0b);
  color: #3b2503;
  box-shadow: 0 8px 20px -8px rgba(11, 28, 38, 0.7);
}

.map-shell :deep(.ybs-bus-icon.is-live .map-bus__body) {
  background: linear-gradient(150deg, #34d399, #059669);
  color: #052e22;
}

.map-shell :deep(.map-bus__heading) {
  position: absolute;
  inset: -3px;
  display: flex;
  justify-content: center;
  color: #0b1c26;
  transform-origin: 50% 50%;
  transition: transform 0.45s linear;
  filter: drop-shadow(0 1px 1px rgba(255, 255, 255, 0.9));
}

.map-shell :deep(.map-arrow) {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 1.5px solid rgba(255, 255, 255, 0.9);
  border-radius: 50%;
  background: rgba(14, 116, 144, 0.92);
  color: #fff;
  box-shadow: 0 2px 6px -2px rgba(11, 28, 38, 0.6);
}

.map-shell :deep(.map-user) {
  position: relative;
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
}

.map-shell :deep(.map-user__pulse) {
  position: absolute;
  inset: 4px;
  border-radius: 50%;
  background: rgba(37, 99, 235, 0.3);
  animation: user-pulse 2s ease-out infinite;
}

.map-shell :deep(.map-user__dot) {
  position: relative;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 3px solid #fff;
  border-radius: 50%;
  background: linear-gradient(150deg, #60a5fa, #2563eb);
  color: #fff;
  box-shadow: 0 5px 14px -6px rgba(11, 28, 38, 0.7);
}

.map-shell :deep(.popup__head) {
  display: flex;
  align-items: flex-start;
  gap: 9px;
}

.map-shell :deep(.ybs-street-chip) {
  background: transparent;
  border: 0;
}

.map-shell :deep(.map-street-chip) {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border: 1px solid rgba(11, 28, 38, 0.08);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.95);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: 10.5px;
  font-weight: 650;
  white-space: nowrap;
  box-shadow: 0 6px 18px -10px rgba(11, 28, 38, 0.5);
  letter-spacing: 0.01em;
}

.map-shell :deep(.map-street-chip__dot) {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #94a3b8;
}

.map-shell :deep(.map-street-chip.is-on) {
  background: #d1fae5;
  border-color: rgba(5, 150, 105, 0.25);
  color: #047857;
}

.map-shell :deep(.map-street-chip.is-on .map-street-chip__dot) {
  background: #10b981;
  box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.16);
}

.map-shell :deep(.map-street-chip.is-loading) {
  background: #fef3c7;
  border-color: rgba(245, 158, 11, 0.3);
  color: #92400e;
}

.map-shell :deep(.map-street-chip.is-loading .map-street-chip__dot) {
  background: #f59e0b;
  animation: blink 1.2s ease-in-out infinite;
}

.map-shell :deep(.map-street-chip.is-fallback) {
  background: #f4f6f7;
  color: var(--ink-soft);
}

.map-shell :deep(.popup__badge) {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  flex: none;
  border-radius: 8px;
  background: var(--brand-soft);
  color: var(--brand-strong);
  font-family: var(--font-sans);
  font-size: 11px;
  font-weight: 800;
}

.map-shell :deep(.popup__badge--start) {
  background: #d1fae5;
  color: #047857;
}

.map-shell :deep(.popup__badge--end) {
  background: #ffe4e6;
  color: #be123c;
}

.map-shell :deep(.popup__badge--bus) {
  background: var(--accent-soft);
  color: #92400e;
}

.map-shell :deep(.popup__badge--user) {
  background: #dbeafe;
  color: #1d4ed8;
}

.map-shell :deep(.popup__titles) {
  min-width: 0;
}

.map-shell :deep(.popup__title) {
  margin: 0;
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.map-shell :deep(.popup__alt) {
  margin: 1px 0 0;
  color: var(--ink-muted);
  font-family: var(--font-mm);
  font-size: 11px;
  line-height: 1.75;
  overflow-wrap: anywhere;
}

.map-shell :deep(.popup__meta) {
  margin: 7px 0 0;
  color: var(--ink-soft);
  font-family: var(--font-sans);
  font-size: 10.5px;
  line-height: 1.5;
}

.map-shell :deep(.popup__coords) {
  margin: 6px 0 0;
  padding-top: 6px;
  border-top: 1px dashed var(--border);
  color: #7b9097;
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: -0.01em;
}

@keyframes bus-halo {
  0% {
    transform: scale(0.75);
    opacity: 0.85;
  }
  80% {
    transform: scale(1.5);
    opacity: 0;
  }
  100% {
    transform: scale(1.5);
    opacity: 0;
  }
}

@keyframes user-pulse {
  0% {
    transform: scale(0.7);
    opacity: 0.9;
  }
  75% {
    transform: scale(1.7);
    opacity: 0;
  }
  100% {
    transform: scale(1.7);
    opacity: 0;
  }
}

@media (max-width: 760px) {
  .map-actions {
    top: 8px;
    right: 8px;
  }

  .map-btn {
    width: 42px;
    height: 42px;
    padding: 0;
    justify-content: center;
    border-radius: 999px;
  }

  .map-btn span:not(.spinner) {
    display: none;
  }

  .map-legend {
    top: 8px;
    left: 8px;
    max-width: 150px;
  }

  .map-legend__list li {
    font-size: 0.63rem;
  }

  .map-shell :deep(.leaflet-control-zoom) {
    margin: 0 8px 34px 0 !important;
  }

  .map-shell :deep(.leaflet-control-attribution) {
    max-width: 64%;
    white-space: normal;
    line-height: 1.35;
    text-align: right;
  }
}

@media (prefers-reduced-motion: reduce) {
  .map-shell :deep(.map-bus__halo),
  .map-shell :deep(.map-user__pulse) {
    animation: none;
  }

  .map-shell :deep(.map-bus__heading) {
    transition: none;
  }
}
</style>
