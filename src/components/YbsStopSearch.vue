<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import YbsIcon from '@/components/YbsIcon.vue'
import { useLocale } from '@/composables/useLocale'
import { ensureIndex, searchStops } from '@/services/stopSearchService'
import type { StopMatch } from '@/services/stopSearchService'

const emit = defineEmits<{
  /** Emitted when the user taps one of the bus chips for a stop. */
  pick: [routeId: string, seq: number]
}>()

const { t, lang } = useLocale()

const query = ref('')
const results = ref<StopMatch[]>([])
const phase = ref<'idle' | 'building' | 'searching' | 'done'>('idle')
const indexReady = ref(false)

/** Results with many buses are collapsed; this tracks the expanded ones. */
const CHIP_LIMIT = 12
const expandedIds = ref<Record<string, boolean>>({})

function visibleBuses(match: StopMatch): StopMatch['buses'] {
  return expandedIds.value[match.id] ? match.buses : match.buses.slice(0, CHIP_LIMIT)
}

function toggleExpanded(id: string): void {
  expandedIds.value = { ...expandedIds.value, [id]: !expandedIds.value[id] }
}

let debounceTimer: ReturnType<typeof setTimeout> | null = null
let searchToken = 0
let disposed = false

function stopName(match: StopMatch): string {
  return lang.value === 'my' && match.nameMy ? match.nameMy : match.nameEn || t('names.unnamedStop')
}

function stopRoad(match: StopMatch): string {
  return match.road
}

async function runSearch(): Promise<void> {
  const value = query.value.trim()
  const token = ++searchToken
  if (value.length < 2) {
    results.value = []
    phase.value = 'idle'
    return
  }

  if (!indexReady.value) {
    phase.value = 'building'
    try {
      await ensureIndex()
      if (disposed || token !== searchToken) return
      indexReady.value = true
    } catch {
      if (disposed || token !== searchToken) return
      phase.value = 'done'
      results.value = []
      return
    }
  } else {
    phase.value = 'searching'
  }

  const matches = await searchStops(value, { limit: 40 })
  if (disposed || token !== searchToken) return
  results.value = matches
  phase.value = 'done'
}

watch(query, () => {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => void runSearch(), 220)
})

// If the index was already persisted, warm it up quietly.
watch(indexReady, () => {})
if (typeof window !== 'undefined') {
  // Kick the index build a beat after mount so the first search feels instant.
  setTimeout(() => {
    if (!disposed && query.value.trim().length >= 2) return
    void ensureIndex()
      .then(() => {
        if (!disposed) indexReady.value = true
      })
      .catch(() => {})
  }, 1500)
}

onBeforeUnmount(() => {
  disposed = true
  if (debounceTimer) clearTimeout(debounceTimer)
})
</script>

<template>
  <div class="stop-search">
    <header class="stop-search__head">
      <h2 class="stop-search__title">
        <YbsIcon name="search" :size="15" />
        {{ t('stopSearch.title') }}
      </h2>
      <p class="stop-search__subtitle">{{ t('stopSearch.subtitle') }}</p>

      <div class="stop-search__field">
        <YbsIcon class="stop-search__field-icon" name="search" :size="15" />
        <input
          v-model="query"
          type="search"
          class="stop-search__input"
          :placeholder="t('stopSearch.placeholder')"
          :aria-label="t('stopSearch.label')"
          autocomplete="off"
          spellcheck="false"
        />
        <button
          v-if="query"
          type="button"
          class="stop-search__clear"
          :aria-label="t('stopSearch.clear')"
          @click="query = ''"
        >
          <YbsIcon name="x" :size="14" />
        </button>
      </div>
    </header>

    <div class="stop-search__body" aria-live="polite">
      <div v-if="phase === 'building'" class="stop-search__state">
        <span class="stop-search__spinner" />
        <p>{{ t('stopSearch.building') }}</p>
        <small>{{ t('stopSearch.buildingHint') }}</small>
      </div>

      <div v-else-if="phase === 'searching'" class="stop-search__state">
        <span class="stop-search__spinner" />
        <p>{{ t('common.loading') }}</p>
      </div>

      <div
        v-else-if="phase === 'idle' && query.trim().length > 0 && query.trim().length < 2"
        class="stop-search__state"
      >
        <p>{{ t('stopSearch.minChars') }}</p>
      </div>

      <div v-else-if="phase === 'idle'" class="stop-search__state">
        <span class="stop-search__state-icon"><YbsIcon name="map-pin" :size="20" /></span>
        <p class="stop-search__state-title">{{ t('stopSearch.idleTitle') }}</p>
        <p>{{ t('stopSearch.idleBody') }}</p>
      </div>

      <div
        v-else-if="phase === 'done' && results.length === 0 && query.trim().length >= 2"
        class="stop-search__state"
      >
        <span class="stop-search__state-icon"><YbsIcon name="alert-triangle" :size="20" /></span>
        <p class="stop-search__state-title">{{ t('stopSearch.emptyTitle') }}</p>
        <p>{{ t('stopSearch.emptyBody') }}</p>
      </div>

      <template v-else-if="phase === 'done'">
        <p class="stop-search__count">
          {{ t('stopSearch.results', { count: results.length }) }}
        </p>
        <ul class="stop-search__list">
          <li v-for="match in results" :key="match.id" class="stop-result">
            <div class="stop-result__head">
              <span class="stop-result__name">{{ stopName(match) }}</span>
              <span class="stop-result__buses">{{ match.buses.length }}</span>
            </div>
            <p v-if="stopRoad(match)" class="stop-result__road">{{ stopRoad(match) }}</p>
            <div class="stop-result__chips">
              <button
                v-for="bus in visibleBuses(match)"
                :key="`${bus.routeId}-${bus.seq}`"
                type="button"
                class="stop-result__chip"
                :title="t('stopSearch.busChipAria', { number: bus.routeNumber })"
                @click="emit('pick', bus.routeId, bus.seq)"
              >
                <YbsIcon name="bus" :size="12" />
                <span>{{ bus.routeNumber }}</span>
              </button>
              <button
                v-if="match.buses.length > CHIP_LIMIT"
                type="button"
                class="stop-result__more"
                :aria-expanded="Boolean(expandedIds[match.id])"
                @click="toggleExpanded(match.id)"
              >
                <YbsIcon v-if="expandedIds[match.id]" name="x" :size="11" />
                <span v-else>+{{ match.buses.length - CHIP_LIMIT }}</span>
                <span class="stop-result__more-label">
                  {{ expandedIds[match.id] ? t('stopSearch.showLess') : t('stopSearch.showAll') }}
                </span>
              </button>
            </div>
          </li>
        </ul>
      </template>
    </div>
  </div>
</template>

<style scoped>
.stop-search {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}

.stop-search__head {
  padding: 14px 16px 12px;
  border-bottom: 1px solid var(--border-soft, var(--border));
}

.stop-search__title {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  font-size: 0.86rem;
  font-weight: 750;
  color: var(--ink);
}

.stop-search__title .ybs-icon {
  color: var(--brand);
}

.stop-search__subtitle {
  margin: 3px 0 10px;
  font-size: 0.72rem;
  color: var(--ink-muted);
}

.stop-search__field {
  position: relative;
  display: flex;
  align-items: center;
}

.stop-search__field-icon {
  position: absolute;
  left: 11px;
  color: var(--ink-faint, var(--ink-muted));
  pointer-events: none;
}

.stop-search__input {
  width: 100%;
  height: 38px;
  padding: 0 34px 0 34px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--surface-sunken, #fff);
  color: var(--ink);
  font: inherit;
  font-size: 0.8rem;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.stop-search__input::-webkit-search-cancel-button {
  appearance: none;
}

.stop-search__input:focus {
  border-color: var(--brand);
  box-shadow: 0 0 0 3px rgba(14, 116, 144, 0.15);
}

.stop-search__clear {
  position: absolute;
  right: 8px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: 50%;
  background: rgba(11, 28, 38, 0.07);
  color: var(--ink-muted);
  cursor: pointer;
}

.stop-search__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 10px 12px 14px;
}

.stop-search__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 160px;
  padding: 18px 12px;
  text-align: center;
  color: var(--ink-muted);
  font-size: 0.76rem;
}

.stop-search__state p {
  margin: 0;
  max-width: 300px;
}

.stop-search__state-title {
  font-weight: 700;
  color: var(--ink);
}

.stop-search__state-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: rgba(14, 116, 144, 0.1);
  color: var(--brand);
  margin-bottom: 4px;
}

.stop-search__spinner {
  width: 20px;
  height: 20px;
  border: 2.5px solid rgba(14, 116, 144, 0.2);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: stop-search-spin 0.8s linear infinite;
}

@keyframes stop-search-spin {
  to {
    transform: rotate(360deg);
  }
}

.stop-search__count {
  margin: 2px 2px 8px;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ink-faint, var(--ink-muted));
}

.stop-search__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.stop-result {
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface-sunken, #fff);
  transition: border-color 0.15s ease;
}

.stop-result:hover {
  border-color: var(--brand);
}

.stop-result__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.stop-result__name {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink);
  line-height: 1.35;
}

.stop-result__buses {
  flex: none;
  display: inline-grid;
  place-items: center;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  border-radius: 999px;
  background: rgba(14, 116, 144, 0.12);
  color: var(--brand);
  font-size: 0.68rem;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}

.stop-result__road {
  margin: 2px 0 0;
  font-size: 0.7rem;
  color: var(--ink-muted);
}

.stop-result__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 8px;
}

.stop-result__chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 9px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  font-size: 0.7rem;
  font-weight: 700;
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease,
    border-color 0.15s ease,
    transform 0.1s ease;
}

.stop-result__chip .ybs-icon {
  color: var(--ink-muted);
}

.stop-result__chip:hover {
  background: var(--brand);
  border-color: var(--brand);
  color: #fff;
}

.stop-result__chip:hover .ybs-icon {
  color: rgba(255, 255, 255, 0.85);
}

.stop-result__chip:active {
  transform: scale(0.96);
}

.stop-result__more {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 10px;
  border: 1px dashed var(--brand);
  border-radius: 999px;
  background: var(--brand-soft, rgba(14, 116, 144, 0.08));
  color: var(--brand);
  font: inherit;
  font-size: 0.68rem;
  font-weight: 750;
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.stop-result__more:hover {
  background: var(--brand);
  color: #fff;
}
</style>
