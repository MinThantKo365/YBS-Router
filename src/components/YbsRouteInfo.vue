<script setup lang="ts">
import { computed } from 'vue'
import type { BusTrackingMode, YbsRoute, YbsStop } from '@/types/ybs'
import { useLocale } from '@/composables/useLocale'
import { formatDistance } from '@/utils/format'
import { stopPrimaryName, stopSecondaryName } from '@/utils/stopNames'
import YbsIcon from './YbsIcon.vue'

const props = defineProps<{
  route: YbsRoute | null
  loading: boolean
  error: string | null
  busMode: BusTrackingMode
  nextStop: YbsStop | null
  hasBusFix: boolean
}>()

const emit = defineEmits<{
  retry: []
}>()

const { t, lang } = useLocale()

const paymentSupported = computed(() => {
  const value = props.route?.qrPayment ?? ''
  return /supported/i.test(value) && !/not available/i.test(value)
})

const busModeLabel = computed(() => {
  if (props.busMode === 'simulated') return t('bus.status.simulated')
  if (props.busMode === 'live') return t('bus.status.live')
  return t('bus.status.unavailable')
})

const nextStopLabel = computed(() => {
  if (!props.hasBusFix) return t('route.noBusFix')
  if (!props.nextStop) return t('route.noNextStop')
  return stopPrimaryName(props.nextStop, lang.value) || t('names.unnamedStop')
})

function primary(stop: YbsStop): string {
  return stopPrimaryName(stop, lang.value) || t('names.unnamedStop')
}

function secondary(stop: YbsStop): string {
  return stopSecondaryName(stop, lang.value)
}
</script>

<template>
  <section class="info card" :aria-busy="loading">
    <header class="card-head">
      <div>
        <p class="eyebrow">{{ t('route.infoTitle') }}</p>
        <h2 v-if="route" class="card-title">YBS {{ route.number }}</h2>
        <h2 v-else class="card-title">—</h2>
      </div>
      <span v-if="route?.agency" class="agency-chip">{{ route.agency }}</span>
    </header>

    <div v-if="loading" class="skeleton-list" aria-hidden="true">
      <span class="skeleton-block skeleton-block--title" />
      <span class="skeleton-block" />
      <span class="skeleton-block" />
      <span class="skeleton-block skeleton-block--tall" />
    </div>

    <div v-else-if="error" class="state-block state-block--compact">
      <YbsIcon name="alert-triangle" :size="24" />
      <h3>{{ t('error.unknown') }}</h3>
      <p>{{ error }}</p>
      <button type="button" class="btn btn--primary btn--sm" @click="emit('retry')">
        <YbsIcon name="refresh" :size="14" />
        {{ t('error.retry') }}
      </button>
    </div>

    <div v-else-if="!route" class="state-block state-block--compact">
      <YbsIcon name="route" :size="24" />
      <h3>{{ t('route.emptyTitle') }}</h3>
      <p>{{ t('route.emptyBody') }}</p>
    </div>

    <template v-else>
      <div class="hero">
        <div class="hero__number">{{ route.number }}</div>
        <div class="hero__text">
          <p v-if="route.variant" class="hero__variant">{{ route.variant }}</p>
          <p v-if="route.lineName" class="hero__line" lang="my">{{ route.lineName }}</p>
          <span v-if="route.isLoop" class="loop-chip">{{ t('route.roundTrip') }}</span>
        </div>
      </div>

      <div class="direction">
        <div class="direction__endpoint">
          <span class="endpoint-badge endpoint-badge--start">A</span>
          <div class="endpoint-text">
            <span class="endpoint-label">
              {{ t('route.start') }}
              <span class="endpoint-seq">#{{ route.start.seq }}</span>
            </span>
            <strong class="endpoint-name">{{ primary(route.start) }}</strong>
            <span v-if="secondary(route.start)" class="endpoint-alt" lang="my">
              {{ secondary(route.start) }}
            </span>
          </div>
        </div>

        <div class="direction__line" aria-hidden="true">
          <span class="direction__dot" />
          <span class="direction__dash" />
          <YbsIcon name="arrow-right" :size="13" :stroke-width="2.2" />
        </div>

        <div class="direction__endpoint direction__endpoint--end">
          <span class="endpoint-badge endpoint-badge--end">B</span>
          <div class="endpoint-text">
            <span class="endpoint-label">
              {{ t('route.end') }}
              <span class="endpoint-seq">#{{ route.destination.seq }}</span>
            </span>
            <strong class="endpoint-name">{{ primary(route.destination) }}</strong>
            <span v-if="secondary(route.destination)" class="endpoint-alt" lang="my">
              {{ secondary(route.destination) }}
            </span>
          </div>
        </div>
      </div>

      <div class="bus-summary">
        <div class="bus-summary__col">
          <span class="bus-summary__label">{{ t('route.busStatus') }}</span>
          <span class="status-pill" :class="`status-pill--${busMode}`">
            <span class="status-pill__dot" />
            {{ busModeLabel }}
          </span>
        </div>
        <div class="bus-summary__col bus-summary__col--right">
          <span class="bus-summary__label">{{ t('route.nextStop') }}</span>
          <strong class="bus-summary__value">{{ nextStopLabel }}</strong>
        </div>
      </div>

      <div class="stats">
        <div class="stat">
          <span class="stat__value">{{ route.stops.length }}</span>
          <span class="stat__label">{{ t('stops.title') }}</span>
        </div>
        <div class="stat" :title="t('route.distanceNote')">
          <span class="stat__value">≈ {{ formatDistance(route.distanceMeters, lang) }}</span>
          <span class="stat__label">{{ t('route.distance') }}</span>
        </div>
        <div class="stat">
          <span class="stat__value stat__value--sm">{{ route.agency || t('names.unknownAgency') }}</span>
          <span class="stat__label">{{ t('route.agency') }}</span>
        </div>
        <div class="stat">
          <span class="stat__value stat__value--sm">
            {{ paymentSupported ? t('route.paymentSupported') : t('route.paymentUnavailable') }}
          </span>
          <span class="stat__label">{{ t('route.payment') }}</span>
        </div>
      </div>

      <p v-if="route.isLoop" class="note">
        <YbsIcon name="refresh" :size="13" />
        <span>{{ t('route.loopNote') }}</span>
      </p>
      <p v-else class="note">
        <YbsIcon name="info" :size="13" />
        <span>{{ t('route.oneWayNote') }}</span>
      </p>
      <p class="note note--muted">{{ t('route.distanceNote') }}</p>

      <div class="source">
        <span class="source__label">{{ t('route.dataSource') }}</span>
        <a
          class="source__link"
          href="https://github.com/hidecard/YBS-Bus-Data"
          target="_blank"
          rel="noopener"
        >
          YBS-Bus-Data
        </a>
        <span class="source__note">{{ t('route.dataSourceNote') }}</span>
      </div>

      <details v-if="route.warnings.length" class="warnings">
        <summary>{{ t('route.warnings', { count: route.warnings.length }) }}</summary>
        <ul>
          <li v-for="(warning, index) in route.warnings" :key="index">{{ warning }}</li>
        </ul>
      </details>
    </template>
  </section>
</template>

<style scoped>
.info {
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 16px;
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

.card-title {
  margin: 1px 0 0;
  font-size: 1rem;
  font-weight: 750;
  letter-spacing: -0.01em;
}

.agency-chip {
  flex: none;
  padding: 4px 9px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-sunken);
  color: var(--ink-soft);
  font-size: 0.65rem;
  font-weight: 700;
  white-space: nowrap;
}

.hero {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: 14px;
  background:
    radial-gradient(220px 90px at 100% 0%, rgba(45, 212, 191, 0.2), transparent 70%),
    linear-gradient(140deg, #f0faf7, #ffffff);
  border: 1px solid var(--border);
}

.hero__number {
  display: grid;
  place-items: center;
  min-width: 58px;
  height: 58px;
  padding: 0 8px;
  border-radius: 14px;
  background: var(--brand);
  color: #fff;
  font-size: 1.5rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  box-shadow: 0 10px 22px -12px rgba(13, 107, 95, 0.95);
}

.hero__text {
  min-width: 0;
}

.hero__variant {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--ink);
}

.hero__line {
  margin: 2px 0 0;
  font-family: var(--font-mm);
  font-size: 0.78rem;
  line-height: 1.9;
  color: var(--ink-soft);
}

.loop-chip {
  display: inline-flex;
  align-items: center;
  margin-top: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--brand-soft);
  color: var(--brand-strong);
  font-size: 0.58rem;
  font-weight: 700;
}

.direction {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  padding: 11px;
  border: 1px solid var(--border);
  border-radius: 13px;
  background: var(--surface-sunken);
}

.direction__endpoint {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}

.direction__endpoint--end {
  justify-content: flex-start;
}

.endpoint-badge {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  flex: none;
  border-radius: 50%;
  color: #fff;
  font-size: 0.68rem;
  font-weight: 800;
}

.endpoint-badge--start {
  background: var(--success);
}

.endpoint-badge--end {
  background: var(--danger);
}

.endpoint-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.endpoint-label {
  font-size: 0.58rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--ink-muted);
}

.endpoint-seq {
  font-family: var(--font-mono);
  font-size: 0.55rem;
  font-weight: 600;
  letter-spacing: 0;
  color: #9aacb1;
}

.endpoint-name {
  font-size: 0.8rem;
  font-weight: 700;
  line-height: 1.35;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.endpoint-alt {
  font-family: var(--font-mm);
  font-size: 0.68rem;
  line-height: 1.8;
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}

.direction__line {
  display: flex;
  align-items: center;
  gap: 3px;
  color: var(--brand);
}

.direction__dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--border-strong);
}

.direction__dash {
  width: 16px;
  height: 2px;
  border-radius: 2px;
  background: repeating-linear-gradient(
    to right,
    var(--border-strong) 0 4px,
    transparent 4px 6px
  );
}

.stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 10px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: #fff;
}

.stat__value {
  font-size: 0.86rem;
  font-weight: 750;
  color: var(--ink);
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.stat__value--sm {
  font-size: 0.74rem;
  font-weight: 650;
}

.stat__label {
  font-size: 0.6rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--ink-muted);
}

.bus-summary {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 11px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: #fff;
}

.bus-summary__col {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.bus-summary__col--right {
  align-items: flex-end;
  text-align: right;
}

.bus-summary__label {
  font-size: 0.6rem;
  font-weight: 600;
  color: var(--ink-muted);
}

.bus-summary__value {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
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

.status-pill--simulated .status-pill__dot {
  background: var(--accent);
}

.status-pill--live {
  background: #d1fae5;
  color: #047857;
}

.status-pill--live .status-pill__dot {
  background: var(--success);
}

.note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  font-size: 0.64rem;
  line-height: 1.55;
  color: var(--ink-muted);
}

.note :deep(.ybs-icon) {
  margin-top: 1px;
  flex: none;
  color: var(--brand);
}

.note--muted {
  padding-left: 19px;
  opacity: 0.9;
}

.source {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 5px;
  padding-top: 9px;
  border-top: 1px dashed var(--border);
  font-size: 0.62rem;
  color: var(--ink-muted);
}

.source__label {
  font-weight: 700;
  letter-spacing: 0.02em;
}

.source__link {
  color: var(--brand);
  font-weight: 700;
  text-decoration: none;
}

.source__link:hover {
  text-decoration: underline;
}

.source__note {
  flex-basis: 100%;
  line-height: 1.5;
}

.warnings {
  font-size: 0.66rem;
  color: var(--ink-muted);
}

.warnings summary {
  cursor: pointer;
  font-weight: 650;
}

.warnings ul {
  margin: 6px 0 0;
  padding-left: 16px;
  line-height: 1.55;
}

.state-block--compact {
  padding: 22px 8px;
}

@media (max-width: 1239px) {
  .info {
    overflow-y: visible;
  }
}
</style>
