<script setup lang="ts">
import { computed } from 'vue'
import type {
  BusFix,
  BusTrackingMode,
  ProviderStatus,
  UserLocationStatus,
  UserPosition,
  YbsRoute,
  YbsStop,
} from '@/types/ybs'
import { useLocale } from '@/composables/useLocale'
import {
  formatCoord,
  formatDistance,
  formatHeading,
  formatPercent,
  formatRelativeTime,
  formatSpeed,
} from '@/utils/format'
import { stopPrimaryName } from '@/utils/stopNames'
import YbsIcon from './YbsIcon.vue'

const props = defineProps<{
  route: YbsRoute | null
  fix: BusFix | null
  mode: BusTrackingMode
  providerStatus: ProviderStatus
  nearestStop: YbsStop | null
  nextStop: YbsStop | null
  distanceToNextMeters: number | null
  progress: number
  isStale: boolean
  paused: boolean
  atEnd: boolean
  multiplier: number
  liveAvailable: boolean
  error: string | null
  userStatus: UserLocationStatus
  userPosition: UserPosition | null
  locating: boolean
  now: number
}>()

const emit = defineEmits<{
  'start-simulation': []
  pause: []
  resume: []
  restart: []
  stop: []
  'set-multiplier': [value: number]
  'connect-live': []
  'locate-user': []
  'toggle-user': []
}>()

const { t, lang } = useLocale()

type StatusKind = 'live' | 'simulated' | 'paused' | 'connecting' | 'error' | 'unavailable'

const statusKind = computed<StatusKind>(() => {
  if (props.mode === 'simulated') return props.paused ? 'paused' : 'simulated'
  if (props.mode === 'live') {
    if (props.providerStatus === 'connecting') return 'connecting'
    if (props.providerStatus === 'error') return 'error'
    if (props.providerStatus === 'connected') return 'live'
    return 'unavailable'
  }
  return 'unavailable'
})

const statusLabel = computed(() => {
  switch (statusKind.value) {
    case 'simulated':
      return t('bus.status.simulated')
    case 'paused':
      return t('bus.status.paused')
    case 'live':
      return t('bus.status.live')
    case 'connecting':
      return t('bus.status.connecting')
    case 'error':
      return t('bus.status.error')
    default:
      return t('bus.status.unavailable')
  }
})

const speedModel = computed({
  get: () => String(props.multiplier),
  set: (value: string) => emit('set-multiplier', Number(value)),
})

const updatedLabel = computed(() =>
  props.fix ? formatRelativeTime(props.fix.timestamp, props.now, lang.value) : '',
)

const progressPercent = computed(() => formatPercent(props.progress))
const progressStyle = computed(() => ({ width: `${Math.round(props.progress * 100)}%` }))

const nearestLabel = computed(() => {
  if (!props.nearestStop) return '—'
  const name = stopPrimaryName(props.nearestStop, lang.value) || t('names.unnamedStop')
  return `#${props.nearestStop.seq} · ${name}`
})

const nextLabel = computed(() => {
  if (!props.nextStop) return props.fix ? t('route.noNextStop') : '—'
  const name = stopPrimaryName(props.nextStop, lang.value) || t('names.unnamedStop')
  return `#${props.nextStop.seq} · ${name}`
})

const userMessage = computed(() => {
  switch (props.userStatus) {
    case 'denied':
      return t('bus.locationDenied')
    case 'unavailable':
      return t('bus.locationUnavailable')
    case 'error':
      return t('bus.locationError')
    case 'requesting':
      return t('bus.locating')
    default:
      return ''
  }
})

const userActive = computed(() => props.userStatus === 'active')
</script>

<template>
  <section class="bus-card card">
    <header class="card-head">
      <div class="card-head__title">
        <span class="card-head__icon">
          <YbsIcon name="bus" :size="16" :stroke-width="1.8" />
        </span>
        <div>
          <p class="eyebrow">{{ t('bus.statusLabel') }}</p>
          <h2 class="card-title">{{ t('bus.title') }}</h2>
        </div>
      </div>
      <span class="status-pill" :class="`status-pill--${statusKind}`">
        <span class="status-pill__dot" />
        {{ statusLabel }}
      </span>
    </header>

    <div v-if="!route" class="state-block state-block--compact">
      <YbsIcon name="bus" :size="24" />
      <h3>{{ t('route.emptyTitle') }}</h3>
      <p>{{ t('bus.noRoute') }}</p>
    </div>

    <template v-else>
      <div v-if="!fix" class="empty-state">
        <div class="empty-state__icon">
          <YbsIcon name="navigation" :size="22" />
        </div>
        <h3>{{ t('bus.emptyTitle') }}</h3>
        <p>{{ t('bus.emptyBody') }}</p>

        <div class="empty-state__actions">
          <button type="button" class="btn btn--primary" @click="emit('start-simulation')">
            <YbsIcon name="play" :size="14" />
            {{ t('bus.startDemo') }}
          </button>
          <button
            type="button"
            class="btn btn--ghost"
            :disabled="!liveAvailable"
            @click="emit('connect-live')"
          >
            <YbsIcon name="navigation" :size="14" />
            {{ t('bus.connectLive') }}
          </button>
        </div>

        <p v-if="!liveAvailable" class="config-note">
          <YbsIcon name="info" :size="13" />
          <span>
            <strong>{{ t('bus.notConfigured') }}.</strong>
            {{ t('bus.configureHint') }}
          </span>
        </p>
      </div>

      <template v-else>
        <div class="position-grid">
          <div class="position-cell">
            <span class="position-cell__label">{{ t('bus.lat') }}</span>
            <span class="position-cell__value">{{ formatCoord(fix.lat) }}</span>
          </div>
          <div class="position-cell">
            <span class="position-cell__label">{{ t('bus.lng') }}</span>
            <span class="position-cell__value">{{ formatCoord(fix.lng) }}</span>
          </div>
        </div>

        <div class="updated-row">
          <span class="updated-row__text">
            <YbsIcon name="clock" :size="12" />
            {{ t('bus.updated', { time: updatedLabel }) }}
          </span>
          <span v-if="mode === 'simulated'" class="source-tag">{{ t('bus.sourceSimulated') }}</span>
          <span v-else class="source-tag source-tag--live">{{ t('bus.sourceLive') }}</span>
        </div>

        <div class="progress">
          <div class="progress__head">
            <span>{{ t('bus.progress') }}</span>
            <span class="progress__value">{{ progressPercent }}</span>
          </div>
          <div
            class="progress__track"
            role="progressbar"
            :aria-valuenow="Math.round(progress * 100)"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-label="t('bus.progress')"
          >
            <span class="progress__bar" :style="progressStyle" />
          </div>
          <div class="progress__ends">
            <span>#1</span>
            <span>#{{ route.stops.length }}</span>
          </div>
        </div>

        <div class="stop-cards">
          <div class="stop-card stop-card--nearest">
            <span class="stop-card__label">
              <span class="stop-card__dot" />
              {{ t('bus.nearest') }}
            </span>
            <strong class="stop-card__value">{{ nearestLabel }}</strong>
          </div>
          <div class="stop-card stop-card--next">
            <span class="stop-card__label">
              <span class="stop-card__dot" />
              {{ t('bus.next') }}
            </span>
            <strong class="stop-card__value">{{ nextLabel }}</strong>
            <span v-if="distanceToNextMeters !== null" class="stop-card__distance">
              {{ t('bus.toNext') }} · {{ formatDistance(distanceToNextMeters, lang) }}
            </span>
          </div>
        </div>

        <div class="telemetry">
          <div class="telemetry__item">
            <YbsIcon name="gauge" :size="14" />
            <span>{{ t('bus.heading') }}</span>
            <strong>{{ formatHeading(fix.heading) }}</strong>
          </div>
          <div v-if="fix.speedKph !== null" class="telemetry__item">
            <YbsIcon name="navigation" :size="14" />
            <span>{{ t('bus.speedLabel') }}</span>
            <strong>{{ t('bus.speedValue', { value: formatSpeed(fix.speedKph) }) }}</strong>
          </div>
          <div v-if="fix.accuracyMeters !== null" class="telemetry__item">
            <YbsIcon name="crosshair" :size="14" />
            <span>{{ t('bus.accuracyLabel') }}</span>
            <strong>±{{ Math.round(fix.accuracyMeters) }} m</strong>
          </div>
        </div>

        <p v-if="isStale" class="alert alert--warning">
          <YbsIcon name="alert-triangle" :size="14" />
          {{ t('bus.stale') }}
        </p>

        <p v-if="atEnd" class="alert alert--info">
          <YbsIcon name="flag" :size="14" />
          {{ t('bus.atTerminus') }}
        </p>

        <p v-if="error && mode === 'live'" class="alert alert--error">
          <YbsIcon name="alert-triangle" :size="14" />
          <span>{{ t('bus.errorTitle') }}: {{ error }}</span>
        </p>

        <p v-if="mode === 'simulated'" class="demo-note">
          <YbsIcon name="info" :size="13" />
          <span>{{ t('bus.demoNote') }}</span>
        </p>
        <p v-else-if="mode === 'live'" class="demo-note demo-note--live">
          <YbsIcon name="check" :size="13" />
          <span>{{ t('bus.liveNote') }}</span>
        </p>

        <div class="controls">
          <template v-if="mode === 'simulated'">
            <button
              v-if="!paused"
              type="button"
              class="btn btn--ghost btn--sm"
              @click="emit('pause')"
            >
              <YbsIcon name="pause" :size="13" />
              {{ t('bus.pause') }}
            </button>
            <button v-else type="button" class="btn btn--ghost btn--sm" @click="emit('resume')">
              <YbsIcon name="play" :size="13" />
              {{ t('bus.resume') }}
            </button>
            <button type="button" class="btn btn--ghost btn--sm" @click="emit('restart')">
              <YbsIcon name="refresh" :size="13" />
              {{ t('bus.restart') }}
            </button>
            <button type="button" class="btn btn--ghost btn--sm" @click="emit('stop')">
              <YbsIcon name="stop" :size="13" />
              {{ t('bus.stop') }}
            </button>

            <label class="speed-control">
              <span>{{ t('bus.speed') }}</span>
              <select v-model="speedModel" class="speed-control__select">
                <option value="1">{{ t('bus.speedOption', { value: 1 }) }}</option>
                <option value="10">{{ t('bus.speedOption', { value: 10 }) }}</option>
                <option value="30">{{ t('bus.speedOption', { value: 30 }) }}</option>
                <option value="60">{{ t('bus.speedOption', { value: 60 }) }}</option>
              </select>
            </label>
          </template>

          <template v-else-if="mode === 'live'">
            <button type="button" class="btn btn--ghost btn--sm" @click="emit('stop')">
              <YbsIcon name="stop" :size="13" />
              {{ t('bus.stop') }}
            </button>
          </template>

          <template v-else>
            <button
              type="button"
              class="btn btn--primary btn--sm"
              @click="emit('start-simulation')"
            >
              <YbsIcon name="play" :size="13" />
              {{ t('bus.startDemo') }}
            </button>
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              :disabled="!liveAvailable"
              @click="emit('connect-live')"
            >
              <YbsIcon name="navigation" :size="13" />
              {{ t('bus.connectLive') }}
            </button>
          </template>
        </div>
      </template>

      <div class="user-location">
        <div class="user-location__head">
          <span class="user-location__title">
            <YbsIcon name="crosshair" :size="14" />
            {{ t('bus.userLocation') }}
          </span>
          <button
            type="button"
            class="btn btn--ghost btn--xs"
            :disabled="locating"
            @click="emit('toggle-user')"
          >
            <span v-if="locating" class="spinner spinner--sm" />
            <YbsIcon v-else name="crosshair" :size="12" />
            {{ userActive ? t('bus.stopMyLocation') : t('bus.showMyLocation') }}
          </button>
        </div>
        <p v-if="userMessage" class="user-location__message">{{ userMessage }}</p>
        <p v-else-if="userPosition" class="user-location__coords">
          {{ formatCoord(userPosition.lat) }}, {{ formatCoord(userPosition.lng) }}
          <span v-if="userPosition.accuracyMeters !== null">
            · {{ t('bus.accuracy', { value: `${Math.round(userPosition.accuracyMeters)} m` }) }}
          </span>
        </p>
      </div>
    </template>
  </section>
</template>

<style scoped>
.bus-card {
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 15px;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.card-head__title {
  display: flex;
  align-items: center;
  gap: 9px;
}

.card-head__icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: var(--accent-soft);
  color: #92400e;
}

.card-title {
  margin: 1px 0 0;
  font-size: 0.95rem;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  padding: 4px 9px;
  border-radius: 999px;
  background: var(--surface-sunken);
  color: var(--ink-soft);
  font-size: 0.63rem;
  font-weight: 700;
  white-space: nowrap;
}

.status-pill__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #94a3b8;
}

.status-pill--simulated {
  background: var(--accent-soft);
  color: #92400e;
}

.status-pill--simulated .status-pill__dot,
.status-pill--paused .status-pill__dot {
  background: var(--accent);
}

.status-pill--paused {
  background: #fef3c7;
  color: #92400e;
}

.status-pill--live {
  background: #d1fae5;
  color: #047857;
}

.status-pill--live .status-pill__dot {
  background: var(--success);
  box-shadow: 0 0 0 3px rgba(5, 150, 105, 0.16);
}

.status-pill--error {
  background: var(--danger-soft);
  color: #b91c1c;
}

.status-pill--error .status-pill__dot {
  background: var(--danger);
}

.status-pill--connecting .status-pill__dot {
  background: var(--info);
  animation: blink 1s ease-in-out infinite;
}

.empty-state {
  padding: 14px 8px 4px;
  text-align: center;
}

.empty-state__icon {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  margin: 0 auto 9px;
  border-radius: 14px;
  background: var(--brand-soft);
  color: var(--brand);
}

.empty-state h3 {
  margin: 0 0 5px;
  font-size: 0.87rem;
  font-weight: 700;
}

.empty-state p {
  margin: 0;
  font-size: 0.71rem;
  line-height: 1.6;
  color: var(--ink-muted);
}

.empty-state__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 7px;
  margin-top: 12px;
}

.config-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 12px !important;
  padding: 8px 10px;
  border: 1px dashed var(--border-strong);
  border-radius: 9px;
  background: var(--surface-sunken);
  text-align: left;
  font-size: 0.62rem !important;
  color: var(--ink-muted);
}

.position-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.position-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface-sunken);
}

.position-cell__label {
  font-size: 0.58rem;
  font-weight: 600;
  color: var(--ink-muted);
}

.position-cell__value {
  font-family: var(--font-mono);
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
}

.updated-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.updated-row__text {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.63rem;
  color: var(--ink-muted);
}

.source-tag {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: #92400e;
  font-size: 0.57rem;
  font-weight: 700;
  white-space: nowrap;
}

.source-tag--live {
  background: #d1fae5;
  color: #047857;
}

.progress__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.62rem;
  font-weight: 600;
  color: var(--ink-muted);
}

.progress__value {
  font-family: var(--font-mono);
  color: var(--brand);
  font-weight: 700;
}

.progress__track {
  height: 7px;
  margin-top: 5px;
  border-radius: 999px;
  background: var(--surface-sunken);
  border: 1px solid var(--border);
  overflow: hidden;
}

.progress__bar {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #14b8a6, #0d6b5f);
  transition: width 0.45s ease;
}

.progress__ends {
  display: flex;
  justify-content: space-between;
  margin-top: 4px;
  font-size: 0.55rem;
  font-family: var(--font-mono);
  color: #9aacb1;
}

.stop-cards {
  display: grid;
  grid-template-columns: 1fr;
  gap: 7px;
}

.stop-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 10px;
  border: 1px solid var(--border);
  border-left: 3px solid var(--route);
  border-radius: 10px;
  background: #fff;
}

.stop-card--next {
  border-left-color: var(--accent);
}

.stop-card__label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.58rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--ink-muted);
}

.stop-card__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--route);
}

.stop-card--next .stop-card__dot {
  background: var(--accent);
}

.stop-card__value {
  font-size: 0.76rem;
  font-weight: 650;
  line-height: 1.4;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.stop-card__distance {
  font-size: 0.62rem;
  color: var(--ink-muted);
}

.telemetry {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.telemetry__item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-sunken);
  font-size: 0.6rem;
  color: var(--ink-muted);
}

.telemetry__item strong {
  font-family: var(--font-mono);
  font-size: 0.62rem;
  color: var(--ink-soft);
}

.alert {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  padding: 8px 10px;
  border-radius: 9px;
  font-size: 0.64rem;
  line-height: 1.5;
}

.alert--warning {
  background: var(--accent-soft);
  color: #92400e;
}

.alert--info {
  background: var(--brand-soft);
  color: var(--brand-strong);
}

.alert--error {
  background: var(--danger-soft);
  color: #b91c1c;
}

.demo-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  padding: 8px 10px;
  border-radius: 9px;
  background: #fffbeb;
  border: 1px dashed #fcd34d;
  font-size: 0.62rem;
  line-height: 1.5;
  color: #92400e;
}

.demo-note--live {
  background: #ecfdf5;
  border-color: #6ee7b7;
  color: #047857;
}

.demo-note :deep(.ybs-icon) {
  margin-top: 1px;
  flex: none;
}

.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding-top: 2px;
}

.speed-control {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  font-size: 0.61rem;
  color: var(--ink-muted);
}

.speed-control__select {
  height: 27px;
  padding: 0 6px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: #fff;
  color: var(--ink);
  font: inherit;
  font-size: 0.65rem;
  cursor: pointer;
}

.user-location {
  margin-top: 3px;
  padding-top: 11px;
  border-top: 1px dashed var(--border);
}

.user-location__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.user-location__title {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--ink-soft);
}

.user-location__message {
  margin: 7px 0 0;
  font-size: 0.62rem;
  line-height: 1.5;
  color: var(--ink-muted);
}

.user-location__coords {
  margin: 7px 0 0;
  font-family: var(--font-mono);
  font-size: 0.63rem;
  color: var(--ink-muted);
}

.state-block--compact {
  padding: 20px 6px;
}

@media (max-width: 1239px) {
  .bus-card {
    overflow-y: visible;
  }
}

@keyframes blink {
  50% {
    opacity: 0.35;
  }
}
</style>
