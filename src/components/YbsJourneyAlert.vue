<script setup lang="ts">
import { computed } from 'vue'
import type { JourneyAlert } from '@/types/ybs'
import { useLocale } from '@/composables/useLocale'
import YbsIcon from './YbsIcon.vue'

const props = defineProps<{
  alert: JourneyAlert | null
}>()

const emit = defineEmits<{
  dismiss: []
}>()

const { t } = useLocale()

const kind = computed(() => props.alert?.level ?? 'prepare')

const headline = computed(() => {
  if (props.alert?.level === 'arrived') return t('journey.arrivedTitle')
  // The Myanmar message is the primary warning in every language.
  return 'မှတ်တိုင်ဆင်းရန် အသင့်ပြင်ပါ'
})

const subline = computed(() => {
  if (props.alert?.level === 'arrived') return t('journey.arrivedMessage')
  return t('journey.alertMessage')
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="alert"
      class="journey-alert"
      :class="`journey-alert--${kind}`"
      role="alertdialog"
      aria-live="assertive"
    >
      <div class="journey-alert__card">
        <span class="journey-alert__icon">
          <YbsIcon :name="kind === 'arrived' ? 'check' : 'alert-triangle'" :size="26" />
        </span>
        <div class="journey-alert__text">
          <h2 class="journey-alert__headline" lang="my">{{ headline }}</h2>
          <p class="journey-alert__sub" lang="en">{{ subline }}</p>
          <p v-if="alert.destinationName" class="journey-alert__dest">
            <YbsIcon name="map-pin" :size="13" />
            {{ alert.destinationName }}
          </p>
          <p v-if="alert.level === 'prepare'" class="journey-alert__count">
            {{ t('journey.remainingStops') }}: 2
          </p>
          <p v-else-if="alert.level === 'final'" class="journey-alert__count">
            {{ t('journey.remainingStops') }}: 1
          </p>
        </div>
        <button
          type="button"
          class="journey-alert__close"
          :aria-label="t('common.close')"
          @click="emit('dismiss')"
        >
          <YbsIcon name="x" :size="18" />
        </button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.journey-alert {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: max(16px, env(safe-area-inset-top)) 12px 12px;
  pointer-events: none;
}

.journey-alert__card {
  pointer-events: auto;
  display: flex;
  align-items: flex-start;
  gap: 14px;
  width: min(480px, 100%);
  padding: 18px 18px 16px;
  border-radius: 18px;
  color: #fff;
  box-shadow:
    0 24px 50px -20px rgba(4, 20, 28, 0.75),
    0 0 0 1px rgba(255, 255, 255, 0.12) inset;
  animation: alert-drop 0.28s ease;
}

.journey-alert--prepare .journey-alert__card {
  background: linear-gradient(150deg, #b45309, #92400e);
}

.journey-alert--final .journey-alert__card {
  background: linear-gradient(150deg, #dc2626, #991b1b);
  animation:
    alert-drop 0.28s ease,
    alert-pulse 1.1s ease-in-out 0.3s 3;
}

.journey-alert--arrived .journey-alert__card {
  background: linear-gradient(150deg, #047857, #065f46);
}

.journey-alert__icon {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  flex: none;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.16);
}

.journey-alert__text {
  min-width: 0;
  flex: 1;
}

.journey-alert__headline {
  margin: 0;
  font-family: var(--font-mm);
  font-size: 1.35rem;
  font-weight: 800;
  line-height: 1.5;
  letter-spacing: 0.01em;
}

.journey-alert__sub {
  margin: 2px 0 0;
  font-size: 0.82rem;
  font-weight: 600;
  opacity: 0.92;
}

.journey-alert__dest {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 9px 0 0;
  padding: 6px 10px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.14);
  font-family: var(--font-mm);
  font-size: 0.85rem;
  font-weight: 700;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.journey-alert__count {
  margin: 8px 0 0;
  font-size: 0.75rem;
  font-weight: 700;
  opacity: 0.85;
}

.journey-alert__close {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border: 0;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  cursor: pointer;
  transition: background 0.15s ease;
}

.journey-alert__close:hover {
  background: rgba(255, 255, 255, 0.26);
}

@keyframes alert-drop {
  from {
    transform: translateY(-22px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

@keyframes alert-pulse {
  0%,
  100% {
    box-shadow:
      0 24px 50px -20px rgba(4, 20, 28, 0.75),
      0 0 0 1px rgba(255, 255, 255, 0.12) inset;
  }
  50% {
    box-shadow:
      0 24px 50px -20px rgba(4, 20, 28, 0.75),
      0 0 0 6px rgba(220, 38, 38, 0.35) inset;
  }
}

@media (prefers-reduced-motion: reduce) {
  .journey-alert__card {
    animation: none;
  }
}
</style>