<script setup lang="ts">
import { computed } from 'vue'
import type {
  JourneyAlert,
  JourneyDestination,
  JourneyOption,
  JourneyPhase,
  UserLocationStatus,
  UserPosition,
} from '@/types/ybs'
import { useLocale } from '@/composables/useLocale'
import { formatDistance, formatPercent } from '@/utils/format'
import { stopPrimaryName, stopSecondaryName } from '@/utils/stopNames'
import type { Lang } from '@/i18n/translations'
import YbsIcon from './YbsIcon.vue'

interface JourneyStopsView {
  current: { seq: number; nameEn: string; nameMy: string } | null
  next: { seq: number; nameEn: string; nameMy: string } | null
  remaining: number
  distanceRemainingMeters: number | null
  progress: number
  offRoute: boolean
}

const props = defineProps<{
  phase: JourneyPhase
  destination: JourneyDestination | null
  selectingDestination: boolean
  options: JourneyOption[]
  selectedOption: JourneyOption | null
  optionsError: string | null
  stopsView: JourneyStopsView | null
  alert: JourneyAlert | null
  userStatus: UserLocationStatus
  userPosition: UserPosition | null
  locating: boolean
  /** Stops within the rider's radius (shown in the popup). */
  nearbyCount?: number
}>()

const emit = defineEmits<{
  'open-location': []
  'open-nearest': []
  'pick-destination': []
  'cancel-destination': []
  'find-buses': []
  start: [option: JourneyOption, simulate?: boolean]
  pause: []
  resume: []
  end: []
}>()

const { t, lang } = useLocale()

function name(stop: { nameEn: string; nameMy: string }, l: Lang): string {
  const preferred = l === 'my' ? stop.nameMy : stop.nameEn
  return (preferred || stop.nameEn || stop.nameMy || t('names.unnamedStop')).trim()
}

function secondary(stop: { nameEn: string; nameMy: string }, l: Lang): string {
  const other = (l === 'my' ? stop.nameEn : stop.nameMy).trim()
  return other && other !== name(stop, l) ? other : ''
}

const locationHint = computed(() => {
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

const hasLocation = computed(
  () => props.userStatus === 'active' && props.userPosition !== null,
)

const destinationLabel = computed(() => {
  const dest = props.destination?.stop
  if (!dest) return ''
  return name(dest, lang.value)
})

const destinationSecondary = computed(() => {
  const dest = props.destination?.stop
  return dest ? secondary(dest, lang.value) : ''
})

const progressPercent = computed(() =>
  props.stopsView ? formatPercent(props.stopsView.progress) : '0%',
)
const progressStyle = computed(() => ({
  width: `${Math.round((props.stopsView?.progress ?? 0) * 100)}%`,
}))

const riding = computed(
  () => props.phase === 'active' || props.phase === 'paused' || props.phase === 'arrived',
)

function stopsLabel(count: number): string {
  return count === 1 ? t('journey.oneStopBetween') : t('journey.stopsBetween', { count })
}

function walkLabel(option: JourneyOption): string {
  if (option.boardingDistanceMeters === null) return ''
  return t('journey.walkTo', {
    distance: formatDistance(option.boardingDistanceMeters, lang.value),
  })
}
</script>

<template>
  <section class="journey card">
    <header class="card-head">
      <div class="card-head__title">
        <span class="card-head__icon">
          <YbsIcon name="navigation" :size="16" :stroke-width="1.8" />
        </span>
        <div>
          <p class="eyebrow">{{ t('journey.eyebrow') }}</p>
          <h2 class="card-title">{{ t('journey.title') }}</h2>
        </div>
      </div>
    </header>

    <!-- 1. Open My Location — nearby stops pop up automatically. -->
    <div class="step" :class="{ 'is-done': hasLocation }">
      <div class="step__head">
        <span class="step__num">1</span>
        <strong>{{ t('bus.userLocation') }}</strong>
      </div>
      <button
        type="button"
        class="btn btn--ghost btn--sm"
        :disabled="locating"
        @click="emit('open-location')"
      >
        <span v-if="locating" class="spinner spinner--sm" />
        <YbsIcon v-else name="crosshair" :size="13" />
        {{ locating ? t('bus.locating') : t('bus.showMyLocation') }}
      </button>
      <p v-if="locationHint" class="step__hint step__hint--warn">{{ locationHint }}</p>
      <p v-else-if="hasLocation" class="step__hint step__hint--ok">
        <YbsIcon name="check" :size="12" />
        {{ (nearbyCount ?? 0) > 0 ? t('journey.nearbyCount', { count: nearbyCount ?? 0 }) : '' }}
        {{ userPosition?.accuracyMeters != null
          ? t('bus.accuracy', { value: `${Math.round(userPosition.accuracyMeters)} m` })
          : '' }}
      </p>
      <p v-else class="step__hint">{{ t('journey.locationFirstHint') }}</p>
      <button
        type="button"
        class="btn btn--ghost btn--sm"
        :disabled="!hasLocation"
        @click="emit('open-nearest')"
      >
        <YbsIcon name="map-pin" :size="13" />
        {{ t('journey.nearestStops') }}
      </button>
    </div>

    <!-- 2. Destination — pick from the popup, or tap a stop on the map. -->
    <div class="step" :class="{ 'is-done': destination }">
      <div class="step__head">
        <span class="step__num">2</span>
        <strong>{{ t('journey.destination') }}</strong>
      </div>

      <p v-if="selectingDestination" class="step__hint step__hint--active">
        <YbsIcon name="map-pin" :size="13" />
        {{ t('journey.pickDestination') }}
      </p>

      <template v-else-if="destination">
        <div class="dest-card">
          <div class="dest-card__text">
            <p class="dest-card__name" lang="my">{{ destinationLabel }}</p>
            <p v-if="destinationSecondary" class="dest-card__alt">{{ destinationSecondary }}</p>
          </div>
          <button
            type="button"
            class="link-btn"
            @click="emit('cancel-destination')"
          >
            {{ t('journey.cancelDestination') }}
          </button>
        </div>
      </template>

      <template v-else>
        <button
          type="button"
          class="btn btn--ghost btn--sm"
          @click="emit('pick-destination')"
        >
          <YbsIcon name="map-pin" :size="13" />
          {{ t('journey.destination') }}
        </button>
        <p class="step__hint">{{ t('journey.destinationHint') }}</p>
      </template>
    </div>

    <!-- 3. Available buses -->
    <div v-if="destination" class="step">
      <div class="step__head">
        <span class="step__num">3</span>
        <strong>{{ t('journey.optionsTitle') }}</strong>
      </div>

      <p v-if="phase === 'planning'" class="step__hint">
        <span class="spinner spinner--sm" />
        {{ t('journey.planning') }}
      </p>
      <p v-else-if="optionsError" class="step__hint step__hint--warn">{{ optionsError }}</p>
      <p v-else-if="options.length === 0" class="step__hint step__hint--warn">
        {{ t('journey.noOptions') }}
      </p>

      <div v-if="!hasLocation && options.length > 0" class="step__hint">
        {{ t('journey.noLocation') }}
      </div>

      <ul class="option-list">
        <li v-for="option in options" :key="option.routeId" class="option">
          <div class="option__head">
            <span class="option__bus">
              <YbsIcon name="bus" :size="14" />
              {{ option.routeNumber }}
              <template v-if="option.variant"> · {{ option.variant }}</template>
            </span>
            <span class="option__stops">{{ stopsLabel(option.stopsBetween) }}</span>
          </div>

          <div class="option__route">
            <div class="option__point">
              <span class="option__dot option__dot--board" />
              <div>
                <p class="option__stop-name" lang="my">
                  {{ name(option.boardingStop, lang) }}
                </p>
                <p class="option__point-label">{{ t('journey.boarding') }}</p>
              </div>
            </div>
            <div class="option__point">
              <span class="option__dot option__dot--dest" />
              <div>
                <p class="option__stop-name" lang="my">
                  {{ name(option.destinationStop, lang) }}
                </p>
                <p class="option__point-label">{{ t('journey.destinationStop') }}</p>
              </div>
            </div>
          </div>

          <p v-if="option.walkToBoard" class="option__note">
            <YbsIcon name="alert-triangle" :size="12" />
            {{ walkLabel(option) }}
          </p>
          <p v-else-if="option.fromRouteStart" class="option__note">
            <YbsIcon name="info" :size="12" />
            {{ t('journey.fromStart') }}
          </p>

          <div class="option__actions">
            <button
              type="button"
              class="btn btn--ghost btn--xs option__simulate"
              @click="emit('start', option, true)"
            >
              {{ t('journey.simulateTest') }}
            </button>
            <button
              type="button"
              class="btn btn--primary btn--sm option__start"
              @click="emit('start', option)"
            >
              <YbsIcon name="play" :size="12" />
              {{ t('journey.start') }}
            </button>
          </div>
        </li>
      </ul>
    </div>

    <!-- 4. Riding -->
    <div v-if="riding && selectedOption" class="ride">
      <div class="ride__head">
        <span class="ride__bus">
          <YbsIcon name="bus" :size="16" />
          YBS {{ selectedOption.routeNumber }}
        </span>
        <span class="status-pill" :class="phase === 'paused' ? 'status-pill--paused' : 'status-pill--live'">
          <span class="status-pill__dot" />
          {{
            phase === 'arrived'
              ? t('journey.arrivedTitle')
              : phase === 'paused'
                ? t('bus.status.paused')
                : t('journey.liveTracking')
          }}
        </span>
      </div>

      <p class="ride__note">{{ t('journey.realGpsNote') }}</p>

      <p v-if="stopsView?.offRoute && phase === 'active'" class="ride__offroute">
        <YbsIcon name="alert-triangle" :size="13" />
        {{ t('journey.offRoute') }}
      </p>

      <div class="ride-grid">
        <div class="ride-cell">
          <span class="ride-cell__label">{{ t('journey.currentStop') }}</span>
          <strong class="ride-cell__value" lang="my">
            {{ stopsView?.current ? name(stopsView.current, lang) : '—' }}
          </strong>
        </div>
        <div class="ride-cell">
          <span class="ride-cell__label">{{ t('journey.nextStop') }}</span>
          <strong class="ride-cell__value" lang="my">
            {{ stopsView?.next ? name(stopsView.next, lang) : '—' }}
          </strong>
        </div>
        <div class="ride-cell">
          <span class="ride-cell__label">{{ t('journey.remainingStops') }}</span>
          <strong class="ride-cell__value ride-cell__value--count">
            {{ stopsView?.remaining ?? '—' }}
          </strong>
        </div>
        <div class="ride-cell">
          <span class="ride-cell__label">{{ t('journey.remainingDistance') }}</span>
          <strong class="ride-cell__value">
            {{
              stopsView
                ? formatDistance(stopsView.distanceRemainingMeters, lang)
                : '—'
            }}
          </strong>
        </div>
      </div>

      <div class="progress">
        <div class="progress__head">
          <span>{{ t('journey.progress') }}</span>
          <span class="progress__value">{{ progressPercent }}</span>
        </div>
        <div
          class="progress__track"
          role="progressbar"
          :aria-valuenow="Math.round((stopsView?.progress ?? 0) * 100)"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-label="t('journey.progress')"
        >
          <span class="progress__bar" :style="progressStyle" />
        </div>
      </div>

      <div class="ride-controls">
        <button
          v-if="phase === 'active'"
          type="button"
          class="btn btn--ghost btn--sm"
          @click="emit('pause')"
        >
          <YbsIcon name="pause" :size="13" />
          {{ t('journey.pause') }}
        </button>
        <button
          v-else-if="phase === 'paused'"
          type="button"
          class="btn btn--primary btn--sm"
          @click="emit('resume')"
        >
          <YbsIcon name="play" :size="13" />
          {{ t('journey.resume') }}
        </button>
        <button
          v-if="phase !== 'arrived'"
          type="button"
          class="btn btn--ghost btn--sm btn--danger"
          @click="emit('end')"
        >
          <YbsIcon name="stop" :size="13" />
          {{ t('journey.end') }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.journey {
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 16px 16px 18px;
  overflow-y: auto;
  /* Softer, rounder corners for the journey panel. */
  border-radius: 28px;
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 12px;
}

.card-head__title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.card-head__icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: 12px;
  background: var(--brand-soft);
  color: var(--brand-strong);
}

.card-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 750;
  line-height: 1.3;
  color: var(--ink);
}

.step {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 13px 0;
  border-top: 1px dashed var(--border);
}

.step:first-of-type {
  border-top: 0;
}

.step__head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.82rem;
  color: var(--ink);
}

.step__num {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  flex: none;
  border-radius: 999px;
  background: var(--brand-soft);
  color: var(--brand-strong);
  font-size: 0.66rem;
  font-weight: 800;
}

.step.is-done .step__num {
  background: var(--brand);
  color: #fff;
}

.step .btn {
  align-self: flex-start;
}

.step__hint {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: 0.72rem;
  line-height: 1.55;
  color: var(--ink-muted);
}

.step__hint--warn {
  color: #b45309;
}

.step__hint--ok {
  color: var(--success);
  font-weight: 650;
}

.step__hint--active {
  padding: 8px 10px;
  border-radius: 14px;
  background: var(--accent-soft);
  color: #92400e;
  font-weight: 650;
}

.dest-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 18px;
  background: var(--surface-sunken);
}

.dest-card__text {
  min-width: 0;
}

.dest-card__name {
  margin: 0;
  font-family: var(--font-mm);
  font-size: 0.9rem;
  font-weight: 750;
  line-height: 1.5;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.dest-card__alt {
  margin: 1px 0 0;
  font-size: 0.7rem;
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}

/* ---------- Option list ---------- */

.option-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.option {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 20px;
  background: var(--surface-sunken);
}

.option__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.option__bus {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--brand-soft);
  color: var(--brand-strong);
  font-size: 0.78rem;
  font-weight: 800;
}

.option__stops {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--ink-soft);
  white-space: nowrap;
}

.option__route {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.option__point {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}

.option__dot {
  width: 9px;
  height: 9px;
  flex: none;
  margin-top: 5px;
  border: 2px solid #fff;
  border-radius: 50%;
  box-shadow: 0 0 0 1px var(--border-strong);
}

.option__dot--board {
  background: var(--success);
}

.option__dot--dest {
  background: var(--danger);
}

.option__stop-name {
  margin: 0;
  font-family: var(--font-mm);
  font-size: 0.8rem;
  font-weight: 700;
  line-height: 1.5;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.option__point-label {
  margin: 0;
  font-size: 0.64rem;
  font-weight: 650;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-muted);
}

.option__note {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 0;
  font-size: 0.7rem;
  font-weight: 600;
  color: #92400e;
}

.option__start {
  align-self: flex-end;
}

.option__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.option__simulate {
  font-size: 0.66rem;
}

/* ---------- Ride panel ---------- */

.ride {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 12px;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: 20px;
  background: var(--brand-soft);
}

.ride__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ride__bus {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 1rem;
  font-weight: 800;
  color: var(--brand-strong);
}

.ride__note {
  margin: 0;
  font-size: 0.68rem;
  line-height: 1.5;
  color: var(--ink-soft);
}

.ride__offroute {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 8px 10px;
  border-radius: 10px;
  background: #fef3c7;
  color: #92400e;
  font-size: 0.7rem;
  font-weight: 650;
  line-height: 1.5;
}

.ride-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.ride-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.72);
  min-width: 0;
}

.ride-cell__label {
  font-size: 0.62rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-muted);
}

.ride-cell__value {
  font-family: var(--font-mm);
  font-size: 0.82rem;
  font-weight: 700;
  line-height: 1.5;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.ride-cell__value--count {
  font-family: var(--font-sans);
  font-size: 1.1rem;
  font-variant-numeric: tabular-nums;
  color: var(--brand-strong);
}

.ride-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

/* ---------- Status pill (journey) ---------- */

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--surface-sunken);
  color: var(--ink-soft);
  font-size: 0.66rem;
  font-weight: 700;
  white-space: nowrap;
}

.status-pill__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #94a3b8;
}

.status-pill--live {
  background: #d1fae5;
  color: #047857;
}

.status-pill--live .status-pill__dot {
  background: #10b981;
  box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.18);
  animation: journey-pill-pulse 2s ease-out infinite;
}

.status-pill--paused {
  background: var(--accent-soft);
  color: #92400e;
}

.status-pill--paused .status-pill__dot {
  background: #f59e0b;
}

@keyframes journey-pill-pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.4);
  }
  70% {
    box-shadow: 0 0 0 7px rgba(16, 185, 129, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(16, 185, 129, 0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .status-pill--live .status-pill__dot {
    animation: none;
  }
}

.btn--danger {
  color: var(--danger);
}

@media (max-width: 760px) {
  .ride-grid {
    grid-template-columns: 1fr 1fr;
  }

  .journey-alert-headline {
    font-size: 1.2rem;
  }
}
</style>