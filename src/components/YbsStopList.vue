<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { YbsRoute, YbsStop } from '@/types/ybs'
import { useLocale } from '@/composables/useLocale'
import { formatCoord, formatDistance } from '@/utils/format'
import { stopPrimaryName, stopSecondaryName } from '@/utils/stopNames'
import YbsIcon from './YbsIcon.vue'

const props = defineProps<{
  route: YbsRoute | null
  selectedSeq: number | null
  loading: boolean
}>()

const emit = defineEmits<{
  select: [seq: number]
}>()

const { t, lang } = useLocale()
const filter = ref('')
const listEl = ref<HTMLElement | null>(null)

const stops = computed(() => props.route?.stops ?? [])

const filteredStops = computed(() => {
  const query = filter.value.trim().toLowerCase()
  if (!query) return stops.value
  return stops.value.filter((stop) => {
    const haystack = [stop.nameEn, stop.nameMy, stop.road, String(stop.seq)]
      .join(' ')
      .toLowerCase()
    return haystack.includes(query)
  })
})

function badgeFor(stop: YbsStop): string {
  if (!props.route) return ''
  if (stop.seq === props.route.start.seq) return t('stops.startBadge')
  if (stop.seq === props.route.destination.seq) {
    return props.route.isLoop ? t('stops.destinationBadge') : t('stops.endBadge')
  }
  return ''
}

function isTerminal(stop: YbsStop): boolean {
  if (!props.route) return false
  return stop.seq === props.route.start.seq || stop.seq === props.route.destination.seq
}

function selectStop(stop: YbsStop): void {
  emit('select', stop.seq)
}

watch(
  () => props.selectedSeq,
  async (seq) => {
    if (seq === null) return
    await nextTick()
    const container = listEl.value
    const element = container?.querySelector<HTMLElement>(`[data-stop-seq="${seq}"]`)
    if (!container || !element) return

    // Scroll only the list, never the document: on short viewports
    // `scrollIntoView` would shift the whole app.
    const box = container.getBoundingClientRect()
    const rect = element.getBoundingClientRect()
    if (rect.top < box.top) {
      container.scrollBy({ top: rect.top - box.top - 8, behavior: 'smooth' })
    } else if (rect.bottom > box.bottom) {
      container.scrollBy({ top: rect.bottom - box.bottom + 8, behavior: 'smooth' })
    }
  },
)
</script>

<template>
  <section class="stops card" :aria-busy="loading">
    <header class="card-head">
      <div>
        <p class="eyebrow">{{ t('stops.title') }}</p>
        <h2 class="card-title">{{ t('stops.count', { count: stops.length }) }}</h2>
      </div>
      <span
        v-if="route"
        class="direction-chip"
        :title="`${stopPrimaryName(route.start, lang)} → ${stopPrimaryName(route.destination, lang)}`"
      >
        {{ stopPrimaryName(route.start, lang) }}
        <YbsIcon name="arrow-right" :size="12" :stroke-width="2.2" />
        {{ stopPrimaryName(route.destination, lang) }}
      </span>
    </header>

    <label class="filter">
      <YbsIcon name="search" :size="15" class="filter__icon" />
      <span class="visually-hidden">{{ t('stops.filterLabel') }}</span>
      <input
        v-model="filter"
        class="filter__input"
        type="text"
        autocomplete="off"
        :placeholder="t('stops.filterPlaceholder')"
        :aria-label="t('stops.filterLabel')"
      />
      <button
        v-if="filter"
        type="button"
        class="filter__clear"
        :aria-label="t('app.searchClear')"
        @click="filter = ''"
      >
        <YbsIcon name="x" :size="12" :stroke-width="2.4" />
      </button>
    </label>

    <div ref="listEl" class="stop-scroll">
      <div v-if="loading" class="skeleton-list" aria-hidden="true">
        <span v-for="index in 8" :key="index" class="skeleton-row" />
      </div>

      <div v-else-if="!route" class="state-block state-block--compact">
        <YbsIcon name="map-pin" :size="24" />
        <h3>{{ t('stops.emptyTitle') }}</h3>
        <p>{{ t('stops.emptyBody') }}</p>
      </div>

      <div v-else-if="filteredStops.length === 0" class="state-block state-block--compact">
        <YbsIcon name="search" :size="24" />
        <h3>{{ t('stops.noMatch', { query: filter }) }}</h3>
        <button type="button" class="link-btn" @click="filter = ''">
          {{ t('selector.retry') }}
        </button>
      </div>

      <ol v-else class="stop-timeline">
        <li v-for="stop in filteredStops" :key="stop.seq" class="stop-item">
          <button
            type="button"
            class="stop-row"
            :class="{
              'is-selected': stop.seq === selectedSeq,
              'is-terminal': isTerminal(stop),
              'is-start': route && stop.seq === route.start.seq,
              'is-end': route && stop.seq === route.destination.seq,
            }"
            :data-stop-seq="stop.seq"
            :aria-pressed="stop.seq === selectedSeq"
            :aria-label="
              t('stops.selectAria', {
                n: stop.seq,
                name: stopPrimaryName(stop, lang) || t('names.unnamedStop'),
              })
            "
            @click="selectStop(stop)"
          >
            <span class="stop-rail" aria-hidden="true">
              <span class="stop-dot" />
            </span>

            <span class="stop-body">
              <span class="stop-top">
                <span class="stop-name" :lang="lang === 'my' ? 'my' : 'en'">
                  {{ stopPrimaryName(stop, lang) || t('names.unnamedStop') }}
                </span>
                <span v-if="badgeFor(stop)" class="stop-badge">{{ badgeFor(stop) }}</span>
              </span>
              <span
                v-if="stopSecondaryName(stop, lang)"
                class="stop-name-alt"
                :lang="lang === 'my' ? 'en' : 'my'"
              >
                {{ stopSecondaryName(stop, lang) }}
              </span>
              <span class="stop-meta">
                <span v-if="stop.road" class="stop-road">{{ stop.road }}</span>
                <span class="stop-coords">
                  {{ formatCoord(stop.lat) }}, {{ formatCoord(stop.lng) }}
                </span>
              </span>
            </span>

            <span class="stop-side">
              <span class="stop-seq">#{{ stop.seq }}</span>
              <span class="stop-dist">{{ formatDistance(stop.distanceFromStart, lang) }}</span>
            </span>
          </button>
        </li>
      </ol>
    </div>
  </section>
</template>

<style scoped>
.stops {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  overflow: hidden;
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 15px 15px 0;
}

.card-title {
  margin: 1px 0 0;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.direction-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 58%;
  padding: 4px 8px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-sunken);
  color: var(--ink-soft);
  font-size: 0.63rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.filter {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  margin: 11px 15px 0;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface-sunken);
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
}

.filter:focus-within {
  border-color: var(--brand);
  background: #fff;
}

.filter__icon {
  color: var(--ink-muted);
}

.filter__input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 0.78rem;
}

.filter__clear {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 50%;
  background: var(--border);
  color: var(--ink-soft);
  cursor: pointer;
}

.stop-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px 8px 12px 10px;
  margin-top: 6px;
}

.stop-timeline {
  list-style: none;
  margin: 0;
  padding: 0;
}

.stop-item {
  position: relative;
}

.stop-row {
  position: relative;
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr) auto;
  align-items: start;
  gap: 8px;
  width: 100%;
  padding: 9px 8px 10px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background 0.14s ease,
    border-color 0.14s ease;
}

.stop-row:hover {
  background: var(--surface-sunken);
}

.stop-row.is-selected {
  border-color: rgba(13, 107, 95, 0.26);
  background: var(--brand-soft);
}

.stop-rail {
  position: relative;
  display: flex;
  justify-content: center;
  align-self: stretch;
  padding-top: 4px;
}

.stop-rail::before {
  content: '';
  position: absolute;
  top: -12px;
  bottom: -14px;
  width: 2px;
  border-radius: 2px;
  background: repeating-linear-gradient(
    to bottom,
    var(--border-strong) 0 5px,
    transparent 5px 9px
  );
}

.stop-item:first-child .stop-rail::before {
  top: 50%;
}

.stop-item:last-child .stop-rail::before {
  bottom: 50%;
}

.stop-dot {
  position: relative;
  z-index: 1;
  width: 10px;
  height: 10px;
  margin-top: 2px;
  border: 2px solid var(--route);
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 0 3px #fff;
  transition:
    transform 0.16s ease,
    background 0.16s ease,
    border-color 0.16s ease;
}

.stop-row.is-selected .stop-dot {
  border-color: var(--accent);
  background: var(--accent);
  transform: scale(1.25);
}

.stop-row.is-start .stop-dot,
.stop-row.is-end .stop-dot {
  width: 13px;
  height: 13px;
  border: 3px solid #fff;
  background: var(--success);
  box-shadow:
    0 0 0 1.5px var(--success),
    0 0 0 4px #fff;
}

.stop-row.is-end .stop-dot {
  background: var(--danger);
  box-shadow:
    0 0 0 1.5px var(--danger),
    0 0 0 4px #fff;
}

.stop-row.is-start .stop-rail::before,
.stop-row.is-end .stop-rail::before {
  opacity: 0.9;
}

.stop-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.stop-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.stop-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.83rem;
  font-weight: 650;
  line-height: 1.45;
  color: var(--ink);
}

.stop-row.is-selected .stop-name {
  color: var(--brand-strong);
}

.stop-badge {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--ink);
  color: #fff;
  font-size: 0.55rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.stop-row.is-start .stop-badge {
  background: var(--success);
}

.stop-row.is-end .stop-badge {
  background: var(--danger);
}

.stop-name-alt {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mm);
  font-size: 0.72rem;
  line-height: 1.75;
  color: var(--ink-muted);
}

.stop-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-top: 1px;
}

.stop-road {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
  font-size: 0.66rem;
  color: var(--ink-muted);
}

.stop-coords {
  font-family: var(--font-mono);
  font-size: 0.58rem;
  letter-spacing: -0.01em;
  color: #8fa3aa;
  white-space: nowrap;
}

.stop-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
  padding-top: 1px;
  white-space: nowrap;
}

.stop-seq {
  font-family: var(--font-mono);
  font-size: 0.63rem;
  font-weight: 600;
  color: var(--ink-muted);
}

.stop-dist {
  font-size: 0.6rem;
  color: #9aacb1;
}

.state-block--compact {
  padding: 26px 12px;
}

@media (max-width: 1239px) {
  .stop-scroll {
    padding-bottom: 18px;
  }
}
</style>
