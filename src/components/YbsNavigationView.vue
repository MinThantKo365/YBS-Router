<script setup lang="ts">
import { computed } from 'vue'
import type { JourneyOption, YbsRoute } from '@/types/ybs'
import type { NavigationState } from '@/composables/useNavigation'
import { useLocale } from '@/composables/useLocale'
import { formatDistance, formatPercent } from '@/utils/format'
import YbsIcon from './YbsIcon.vue'

const props = defineProps<{
  state: NavigationState
}>()

const emit = defineEmits<{
  recenter: []
  pause: []
  resume: []
  end: []
  done: []
}>()

const { t, lang } = useLocale()

// Readable alias for the template.
const navState = props.state

const distanceLabel = computed(() => {
  const d = navState.instruction?.distanceMeters ?? null
  if (d === null) return ''
  if (d < 40) return ''
  return formatDistance(d, lang.value)
})

const remainingLabel = computed(() =>
  navState.remainingStops === 1
    ? t('journey.oneStopBetween')
    : t('journey.stopsBetween', { count: navState.remainingStops }),
)

const progressPercent = computed(() => formatPercent(navState.progress))
const progressStyle = computed(() => ({
  width: `${Math.round(navState.progress * 100)}%`,
}))

const arrived = computed(() => navState.phase === 'arrived')
</script>

<template>
  <div class="nav-view" :class="{ 'is-arrived': arrived }">
    <!-- Top instruction banner -->
    <header class="nav-top" role="status" aria-live="polite">
      <div class="nav-top__maneuver" :class="`nav-top__maneuver--${navState.phase}`">
        <YbsIcon
          :name="
            navState.phase === 'walking'
              ? 'navigation'
              : navState.phase === 'boarding'
                ? 'bus'
                : navState.phase === 'approaching'
                  ? 'alert-triangle'
                  : navState.phase === 'arrived'
                    ? 'check'
                    : 'arrow-right'
          "
          :size="24"
        />
      </div>
      <div class="nav-top__text">
        <p class="nav-top__instruction" lang="my">
          {{ navState.instruction?.my ?? '' }}
        </p>
        <p v-if="lang === 'my'" class="nav-top__sub" lang="en">
          {{ navState.instruction?.en ?? '' }}
        </p>
        <p class="nav-top__meta">
          <span v-if="navState.instruction?.busNumber" class="nav-top__bus">
            <YbsIcon name="bus" :size="12" :stroke-width="2" />
            YBS {{ navState.instruction.busNumber }}
          </span>
          <span v-if="distanceLabel" class="nav-top__distance">{{ distanceLabel }}</span>
          <span v-if="navState.source === 'simulated'" class="nav-top__sim">
            {{ t('app.demoBadge') }}
          </span>
        </p>
      </div>
    </header>

    <!-- Side controls -->
    <div class="nav-side">
      <button type="button" class="nav-btn" :aria-label="t('nav.recenter')" @click="emit('recenter')">
        <YbsIcon name="crosshair" :size="20" />
      </button>
      <button type="button" class="nav-btn" :aria-label="t('nav.exit')" @click="emit('end')">
        <YbsIcon name="x" :size="20" />
      </button>
    </div>

    <!-- Simulator controls -->
    <div v-if="navState.source === 'simulated'" class="nav-sim-controls">
      <button
        v-if="!navState.simulatorPaused"
        type="button"
        class="btn btn--ghost btn--sm"
        @click="emit('pause')"
      >
        <YbsIcon name="pause" :size="12" />
        {{ t('journey.pause') }}
      </button>
      <button v-else type="button" class="btn btn--primary btn--sm" @click="emit('resume')">
        <YbsIcon name="play" :size="12" />
        {{ t('journey.resume') }}
      </button>
    </div>

    <!-- Bottom info panel -->
    <footer v-if="!arrived" class="nav-bottom">
      <div class="nav-bottom__head">
        <div class="nav-bottom__dest">
          <span class="nav-bottom__pin">
            <YbsIcon name="flag" :size="15" />
          </span>
          <div class="nav-bottom__dest-text">
            <p class="nav-bottom__dest-name" lang="my">
              {{ navState.plan?.option.destinationStop.nameMy || navState.plan?.option.destinationStop.nameEn }}
            </p>
            <p class="nav-bottom__dest-sub">
              {{ t('journey.destination') }} ·
              {{ remainingLabel }}
              <template v-if="navState.distanceToDestination !== null">
                · {{ formatDistance(navState.distanceToDestination, lang) }}
              </template>
            </p>
          </div>
        </div>
        <button type="button" class="btn btn--ghost btn--sm btn--danger" @click="emit('end')">
          <YbsIcon name="stop" :size="12" />
          {{ t('nav.endNavigation') }}
        </button>
      </div>
      <div class="nav-progress">
        <div
          class="nav-progress__track"
          role="progressbar"
          :aria-valuenow="Math.round(navState.progress * 100)"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-label="t('journey.progress')"
        >
          <span class="nav-progress__bar" :style="progressStyle" />
        </div>
        <span class="nav-progress__value">{{ progressPercent }}</span>
      </div>
    </footer>

    <!-- Arrival screen -->
    <div v-if="arrived" class="nav-arrived">
      <div class="nav-arrived__card">
        <span class="nav-arrived__icon">
          <YbsIcon name="check" :size="30" />
        </span>
        <h2 class="nav-arrived__title">{{ t('journey.arrivedTitle') }}</h2>
        <p class="nav-arrived__body">
          {{ navState.plan?.option.destinationStop.nameMy || navState.plan?.option.destinationStop.nameEn }}
        </p>
        <button type="button" class="btn btn--primary" @click="emit('done')">
          {{ t('nav.done') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.nav-view {
  position: absolute;
  inset: 0;
  z-index: 1500;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.nav-view > * {
  pointer-events: auto;
}

/* ---------- Top banner ---------- */

.nav-top {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 10px 10px 0;
  padding: 12px 14px;
  border-radius: 18px;
  background: rgba(8, 47, 40, 0.94);
  color: #eafff8;
  box-shadow: 0 18px 40px -18px rgba(4, 20, 28, 0.85);
  backdrop-filter: blur(8px);
}

.nav-top__maneuver {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex: none;
  border-radius: 14px;
  background: rgba(52, 211, 153, 0.22);
  color: #6ef0c8;
}

.nav-top__maneuver--approaching {
  background: rgba(245, 158, 11, 0.28);
  color: #fcd34d;
}

.nav-top__maneuver--arrived {
  background: rgba(16, 185, 129, 0.3);
  color: #6ee7b7;
}

.nav-top__text {
  min-width: 0;
  flex: 1;
}

.nav-top__instruction {
  margin: 0;
  font-family: var(--font-mm);
  font-size: 1rem;
  font-weight: 750;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.nav-top__sub {
  margin: 1px 0 0;
  font-size: 0.72rem;
  color: rgba(234, 255, 248, 0.75);
}

.nav-top__meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 5px 0 0;
  font-size: 0.7rem;
  font-weight: 650;
}

.nav-top__bus,
.nav-top__distance,
.nav-top__sim {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.13);
  white-space: nowrap;
}

.nav-top__distance {
  font-variant-numeric: tabular-nums;
}

.nav-top__sim {
  background: rgba(245, 158, 11, 0.3);
  color: #fde68a;
}

/* ---------- Side buttons ---------- */

.nav-side {
  position: absolute;
  right: 10px;
  bottom: 190px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.nav-btn {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1px solid rgba(11, 28, 38, 0.08);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.95);
  color: var(--ink);
  cursor: pointer;
  box-shadow: 0 8px 20px -10px rgba(11, 28, 38, 0.55);
}

.nav-btn:hover {
  background: #fff;
}

/* ---------- Simulator controls ---------- */

.nav-sim-controls {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  bottom: 168px;
}

/* ---------- Bottom panel ---------- */

.nav-bottom {
  margin: 0 10px max(10px, env(safe-area-inset-bottom));
  padding: 12px 14px;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 -6px 30px -12px rgba(4, 20, 28, 0.4);
  backdrop-filter: blur(10px);
}

.nav-bottom__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.nav-bottom__dest {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.nav-bottom__pin {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 11px;
  background: #ffe4e6;
  color: #be123c;
}

.nav-bottom__dest-text {
  min-width: 0;
}

.nav-bottom__dest-name {
  margin: 0;
  font-family: var(--font-mm);
  font-size: 0.9rem;
  font-weight: 750;
  line-height: 1.5;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nav-bottom__dest-sub {
  margin: 0;
  font-size: 0.68rem;
  font-weight: 600;
  color: var(--ink-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nav-progress {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-top: 10px;
}

.nav-progress__track {
  flex: 1;
  height: 6px;
  border-radius: 999px;
  background: var(--border);
  overflow: hidden;
}

.nav-progress__bar {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #34d399, var(--brand));
  transition: width 0.4s ease;
}

.nav-progress__value {
  font-size: 0.68rem;
  font-weight: 750;
  color: var(--brand-strong);
  font-variant-numeric: tabular-nums;
}

.btn--danger {
  color: var(--danger);
}

/* ---------- Arrival ---------- */

.nav-arrived {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(6, 40, 33, 0.45);
  backdrop-filter: blur(2px);
}

.nav-arrived__card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 9px;
  width: min(340px, 100%);
  padding: 26px 22px;
  border-radius: 24px;
  background: #fff;
  text-align: center;
  box-shadow: var(--shadow-float);
}

.nav-arrived__icon {
  display: grid;
  place-items: center;
  width: 58px;
  height: 58px;
  border-radius: 50%;
  background: #d1fae5;
  color: #047857;
}

.nav-arrived__title {
  margin: 0;
  font-family: var(--font-mm);
  font-size: 1.1rem;
  font-weight: 800;
  line-height: 1.5;
  color: var(--ink);
}

.nav-arrived__body {
  margin: 0 0 6px;
  font-family: var(--font-mm);
  font-size: 0.85rem;
  font-weight: 650;
  color: var(--ink-soft);
}

@media (max-width: 760px) {
  .nav-top {
    margin-top: max(8px, env(safe-area-inset-top));
    padding: 10px 12px;
    border-radius: 16px;
  }

  .nav-top__instruction {
    font-size: 0.92rem;
  }

  .nav-side {
    bottom: 200px;
    right: 8px;
  }
}
</style>