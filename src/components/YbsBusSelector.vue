<script setup lang="ts">
import { computed } from 'vue'
import type { YbsRouteSummary } from '@/types/ybs'
import { useLocale } from '@/composables/useLocale'
import YbsIcon from './YbsIcon.vue'

const props = defineProps<{
  routes: YbsRouteSummary[]
  selectedId: string | null
  loading: boolean
  error: string | null
  degraded: boolean
  totalRoutes: number
}>()

const emit = defineEmits<{
  select: [id: string]
  retry: []
}>()

const { t } = useLocale()

const hasRoutes = computed(() => props.routes.length > 0)
const noMatches = computed(
  () => !props.loading && props.totalRoutes > 0 && props.routes.length === 0,
)
</script>

<template>
  <section class="selector card" :aria-busy="loading">
    <header class="card-head">
      <div>
        <p class="eyebrow">{{ t('selector.eyebrow') }}</p>
        <h2 class="card-title">{{ t('selector.title') }}</h2>
      </div>
      <span class="count-badge">{{ t('app.routesCount', { count: totalRoutes }) }}</span>
    </header>

    <p v-if="!loading && !error && hasRoutes" class="showing">
      {{ t('selector.showing', { shown: routes.length, total: totalRoutes }) }}
    </p>

    <div v-if="degraded" class="inline-warning">
      <YbsIcon name="alert-triangle" :size="15" />
      <span>{{ t('selector.degraded') }}</span>
      <button type="button" class="link-btn" @click="emit('retry')">
        {{ t('selector.retry') }}
      </button>
    </div>

    <div v-if="loading" class="route-grid" aria-hidden="true">
      <span v-for="index in 18" :key="index" class="route-chip route-chip--skeleton" />
    </div>

    <div v-else-if="!hasRoutes && noMatches" class="state-block state-block--compact">
      <YbsIcon name="search" :size="24" />
      <h3>{{ t('selector.noMatchTitle') }}</h3>
      <p>{{ t('selector.noMatchBody') }}</p>
    </div>

    <div v-else-if="!hasRoutes" class="state-block state-block--compact">
      <YbsIcon name="alert-triangle" :size="24" />
      <h3>{{ t('selector.errorTitle') }}</h3>
      <p>{{ error ? t('error.catalog') : t('selector.emptyBody') }}</p>
      <button type="button" class="btn btn--primary btn--sm" @click="emit('retry')">
        <YbsIcon name="refresh" :size="14" />
        {{ t('error.retry') }}
      </button>
    </div>

    <div v-else class="route-scroll">
      <div class="route-grid" role="group" :aria-label="t('selector.title')">
        <button
          v-for="route in routes"
          :key="route.id"
          type="button"
          class="route-chip"
          :class="{ 'is-selected': route.id === selectedId }"
          :aria-pressed="route.id === selectedId"
          :aria-label="t('selector.chipAria', { name: route.displayName })"
          :title="route.lineName ? `${route.displayName} — ${route.lineName}` : route.displayName"
          @click="emit('select', route.id)"
        >
          <span class="route-chip__number">{{ route.number }}</span>
          <span v-if="route.variant" class="route-chip__variant">{{ route.variant }}</span>
          <span v-else class="route-chip__variant route-chip__variant--muted">
            {{ route.agency || t('names.notAvailable') }}
          </span>
          <YbsIcon
            v-if="route.id === selectedId"
            name="check"
            :size="12"
            :stroke-width="2.6"
            class="route-chip__check"
          />
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.selector {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  min-height: 0;
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.card-title {
  margin: 1px 0 0;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.count-badge {
  flex: none;
  padding: 4px 9px;
  border-radius: 999px;
  background: var(--surface-sunken);
  border: 1px solid var(--border);
  color: var(--ink-soft);
  font-size: 0.68rem;
  font-weight: 600;
  white-space: nowrap;
}

.showing {
  margin: 0;
  color: var(--ink-muted);
  font-size: 0.72rem;
}

.route-scroll {
  min-height: 0;
  max-height: clamp(150px, 30vh, 290px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-right: 2px;
}

.route-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
}

.route-chip {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  min-height: 58px;
  padding: 8px 9px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--surface);
  color: var(--ink);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background 0.15s ease,
    transform 0.15s ease,
    box-shadow 0.15s ease;
}

.route-chip:hover {
  border-color: var(--brand);
  background: var(--brand-soft);
  transform: translateY(-1px);
}

.route-chip:active {
  transform: translateY(0);
}

.route-chip.is-selected {
  border-color: var(--brand);
  background: var(--brand);
  color: #fff;
  box-shadow: 0 8px 18px -10px rgba(13, 107, 95, 0.9);
}

.route-chip__number {
  font-size: 1.02rem;
  font-weight: 750;
  line-height: 1.1;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
}

.route-chip__variant {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.63rem;
  font-weight: 500;
  color: var(--ink-muted);
}

.route-chip__variant--muted {
  opacity: 0.72;
}

.route-chip.is-selected .route-chip__variant {
  color: rgba(255, 255, 255, 0.78);
}

.route-chip__check {
  position: absolute;
  top: 5px;
  right: 5px;
  color: #7ff0dc;
}

.route-chip--skeleton {
  min-height: 58px;
  border: 0;
  background: linear-gradient(
    100deg,
    var(--surface-sunken) 30%,
    #edf4f2 50%,
    var(--surface-sunken) 70%
  );
  background-size: 220% 100%;
  animation: shimmer 1.3s ease-in-out infinite;
  cursor: default;
}

.state-block--compact {
  padding: 18px 8px 12px;
}

@media (min-width: 1240px) {
  .selector {
    height: 100%;
    min-height: 0;
  }

  .route-scroll {
    flex: 1;
    max-height: none;
  }
}

@media (max-width: 1239px) {
  .route-scroll {
    max-height: none;
  }

  .route-grid {
    grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
  }
}
</style>
