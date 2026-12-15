<script setup lang="ts">
import { computed } from 'vue'
import type { NearbyStopEntry } from '@/services/stopSearchService'
import { useLocale } from '@/composables/useLocale'
import { formatDistance } from '@/utils/format'
import YbsIcon from './YbsIcon.vue'

const props = defineProps<{
  stops: NearbyStopEntry[]
  visible: boolean
  loading: boolean
}>()

const emit = defineEmits<{
  /** The rider tapped a nearby stop to make it the destination. */
  pick: [entry: NearbyStopEntry]
  dismiss: []
}>()

const { t, lang } = useLocale()

const sorted = computed(() =>
  props.stops.slice().sort((a, b) => a.meters - b.meters),
)

function stopName(entry: NearbyStopEntry): string {
  const preferred = lang.value === 'my' ? entry.match.nameMy : entry.match.nameEn
  return (preferred || entry.match.nameEn || t('names.unnamedStop')).trim()
}

function busNumbers(entry: NearbyStopEntry): string {
  const numbers = entry.match.buses.map((b) => b.routeNumber)
  const unique = [...new Set(numbers)]
  return unique.join(' · ')
}
</script>

<template>
  <Teleport to="body">
    <div v-if="visible && stops.length > 0" class="nearby-pop" role="dialog" aria-live="polite">
      <div class="nearby-pop__card">
        <header class="nearby-pop__head">
          <span class="nearby-pop__icon">
            <YbsIcon name="map-pin" :size="15" />
          </span>
          <div class="nearby-pop__titles">
            <p class="nearby-pop__title">{{ t('journey.nearbyTitle') }}</p>
            <p class="nearby-pop__subtitle">{{ t('journey.nearbySubtitle') }}</p>
          </div>
          <button
            type="button"
            class="nearby-pop__close"
            :aria-label="t('common.close')"
            @click="emit('dismiss')"
          >
            <YbsIcon name="x" :size="15" />
          </button>
        </header>

        <ul class="nearby-pop__list">
          <li v-for="entry in sorted" :key="entry.match.id">
            <button type="button" class="nearby-item" @click="emit('pick', entry)">
              <span class="nearby-item__dot" />
              <span class="nearby-item__text">
                <span class="nearby-item__name" lang="my">{{ stopName(entry) }}</span>
                <span class="nearby-item__buses">
                  <YbsIcon name="bus" :size="11" :stroke-width="2" />
                  {{ busNumbers(entry) }}
                </span>
              </span>
              <span class="nearby-item__dist">
                {{ formatDistance(entry.meters, lang) }}
              </span>
            </button>
          </li>
        </ul>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.nearby-pop {
  position: fixed;
  left: 50%;
  bottom: max(14px, env(safe-area-inset-bottom));
  transform: translateX(-50%);
  z-index: 2500;
  width: min(430px, calc(100vw - 24px));
}

.nearby-pop__card {
  border: 1px solid var(--border);
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.97);
  box-shadow: var(--shadow-float);
  backdrop-filter: blur(10px);
  overflow: hidden;
  animation: pop-up 0.25s ease;
}

.nearby-pop__head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px 10px;
  border-bottom: 1px dashed var(--border);
}

.nearby-pop__icon {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 10px;
  background: var(--brand-soft);
  color: var(--brand-strong);
}

.nearby-pop__titles {
  min-width: 0;
  flex: 1;
}

.nearby-pop__title {
  margin: 0;
  font-family: var(--font-mm);
  font-size: 0.9rem;
  font-weight: 750;
  line-height: 1.5;
  color: var(--ink);
}

.nearby-pop__subtitle {
  margin: 0;
  font-size: 0.68rem;
  color: var(--ink-muted);
}

.nearby-pop__close {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: none;
  border: 0;
  border-radius: 999px;
  background: var(--surface-sunken);
  color: var(--ink-soft);
  cursor: pointer;
}

.nearby-pop__close:hover {
  background: var(--border);
}

.nearby-pop__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: min(320px, 46dvh);
  margin: 0;
  padding: 8px;
  overflow-y: auto;
  list-style: none;
}

.nearby-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 10px;
  border: 0;
  border-radius: 13px;
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease;
}

.nearby-item:hover {
  background: var(--surface-sunken);
}

.nearby-item__dot {
  width: 9px;
  height: 9px;
  flex: none;
  border: 2px solid #fff;
  border-radius: 50%;
  background: var(--route);
  box-shadow: 0 0 0 1.5px var(--route);
}

.nearby-item__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.nearby-item__name {
  font-family: var(--font-mm);
  font-size: 0.82rem;
  font-weight: 700;
  line-height: 1.5;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nearby-item__buses {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 1px;
  font-size: 0.66rem;
  font-weight: 650;
  color: var(--brand);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nearby-item__dist {
  flex: none;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--brand-soft);
  color: var(--brand-strong);
  font-size: 0.68rem;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

@keyframes pop-up {
  from {
    transform: translateY(14px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .nearby-pop__card {
    animation: none;
  }
}
</style>