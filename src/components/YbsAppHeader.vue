<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Lang } from '@/i18n/translations'
import type { BusTrackingMode } from '@/types/ybs'
import { useLocale } from '@/composables/useLocale'
import YbsIcon from './YbsIcon.vue'

const props = defineProps<{
  routeCount: number
  tracking: BusTrackingMode
}>()

const search = defineModel<string>('search', { required: true })
const language = defineModel<Lang>('language', { required: true })

const { t } = useLocale()
const searchInput = ref<HTMLInputElement | null>(null)

const trackingLabel = computed(() => {
  if (props.tracking === 'live') return t('app.liveBadge')
  if (props.tracking === 'simulated') return t('app.demoBadge')
  return t('app.staticBadge')
})

const routeCountLabel = computed(() =>
  props.routeCount === 1
    ? t('app.routeCountOne')
    : t('app.routesCount', { count: props.routeCount }),
)

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
  if (isEditable(event.target)) return
  event.preventDefault()
  searchInput.value?.focus()
}

onMounted(() => window.addEventListener('keydown', handleKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', handleKeydown))
</script>

<template>
  <header class="app-header">
    <div class="brand">
      <div class="brand__mark" aria-hidden="true">
        <YbsIcon name="bus" :size="23" :stroke-width="1.7" />
      </div>
      <div class="brand__text">
        <p class="brand__title">{{ t('app.title') }}</p>
        <p class="brand__subtitle">{{ t('app.subtitle') }}</p>
      </div>
    </div>

    <label class="search">
      <YbsIcon name="search" :size="17" class="search__icon" />
      <span class="visually-hidden">{{ t('app.searchLabel') }}</span>
      <input
        ref="searchInput"
        v-model="search"
        class="search__input"
        type="text"
        autocomplete="off"
        spellcheck="false"
        :placeholder="t('app.searchPlaceholder')"
        :aria-label="t('app.searchLabel')"
      />
      <button
        v-if="search"
        type="button"
        class="search__clear"
        :aria-label="t('app.searchClear')"
        @click="search = ''"
      >
        <YbsIcon name="x" :size="13" :stroke-width="2.2" />
      </button>
      <kbd v-else class="search__hint" :title="t('app.searchHint')">/</kbd>
    </label>

    <div class="header-actions">
      <span class="route-count">{{ routeCountLabel }}</span>
      <span class="tracking-pill" :class="`tracking-pill--${tracking}`">
        <span class="tracking-pill__dot" aria-hidden="true" />
        {{ trackingLabel }}
      </span>

      <div class="lang-switch" role="group" :aria-label="t('app.languageLabel')">
        <button
          type="button"
          class="lang-switch__btn"
          :class="{ 'is-active': language === 'en' }"
          :aria-pressed="language === 'en'"
          @click="language = 'en'"
        >
          EN
        </button>
        <button
          type="button"
          class="lang-switch__btn lang-switch__btn--my"
          lang="my"
          :class="{ 'is-active': language === 'my' }"
          :aria-pressed="language === 'my'"
          @click="language = 'my'"
        >
          မြန်မာ
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  display: grid;
  grid-template-columns: auto minmax(200px, 1fr) auto;
  align-items: center;
  gap: 24px;
  padding: 13px 22px;
  color: #eaf6f3;
  background:
    radial-gradient(900px 240px at 10% -70%, rgba(52, 211, 153, 0.4), transparent 70%),
    radial-gradient(700px 220px at 88% 130%, rgba(45, 212, 191, 0.22), transparent 70%),
    linear-gradient(120deg, #071f1a 0%, #0a3a30 55%, #0d5245 100%);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 10px 30px -22px rgba(4, 20, 28, 0.9);
  z-index: 20;
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.brand__mark {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 16px;
  color: #06231f;
  background: linear-gradient(145deg, #6ef0c8, #10b981);
  box-shadow:
    0 6px 18px -8px rgba(52, 211, 153, 0.9),
    inset 0 1px 0 rgba(255, 255, 255, 0.35);
  flex: none;
}

.brand__text {
  min-width: 0;
}

.brand__title {
  margin: 0;
  font-size: 1.02rem;
  font-weight: 700;
  letter-spacing: 0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.brand__subtitle {
  margin: 2px 0 0;
  font-family: var(--font-mm);
  font-size: 0.72rem;
  line-height: 1.5;
  color: rgba(234, 246, 243, 0.68);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.search {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 44px;
  padding: 0 14px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 13px;
  background: rgba(255, 255, 255, 0.09);
  backdrop-filter: blur(8px);
  transition:
    border-color 0.18s ease,
    background 0.18s ease,
    box-shadow 0.18s ease;
}

.search:focus-within {
  border-color: rgba(110, 240, 200, 0.75);
  background: rgba(255, 255, 255, 0.14);
  box-shadow: 0 0 0 4px rgba(52, 211, 153, 0.16);
}

.search__icon {
  color: rgba(234, 246, 243, 0.65);
}

.search__input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: 0;
  background: transparent;
  color: #f2fbf9;
  font-family: inherit;
  font-size: 0.9rem;
}

.search__input::placeholder {
  color: rgba(234, 246, 243, 0.52);
}

.search__clear {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 50%;
  color: #0b1c26;
  background: rgba(234, 246, 243, 0.85);
  cursor: pointer;
}

.search__clear:hover {
  background: #fff;
}

.search__hint {
  display: grid;
  place-items: center;
  min-width: 21px;
  height: 21px;
  padding: 0 5px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 6px;
  color: rgba(234, 246, 243, 0.6);
  font-family: var(--font-mono);
  font-size: 0.7rem;
  line-height: 1;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.route-count {
  font-size: 0.68rem;
  font-weight: 600;
  color: rgba(234, 246, 243, 0.55);
  white-space: nowrap;
}

.tracking-pill {
display: none;
  /* display: inline-flex; */
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 11px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
  color: rgba(234, 246, 243, 0.86);
  font-size: 0.72rem;
  font-weight: 600;
  white-space: nowrap;
}

.tracking-pill__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #94a3b8;
}

.tracking-pill--simulated .tracking-pill__dot {
  background: #fbbf24;
  box-shadow: 0 0 0 4px rgba(251, 191, 36, 0.16);
  animation: header-pulse 2s ease-out infinite;
}

.tracking-pill--live .tracking-pill__dot {
  background: #34d399;
  box-shadow: 0 0 0 4px rgba(52, 211, 153, 0.16);
  animation: header-pulse 2s ease-out infinite;
}

.lang-switch {
  display: flex;
  padding: 3px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 999px;
  background: rgba(4, 20, 18, 0.35);
}

.lang-switch__btn {
  min-width: 42px;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  color: rgba(234, 246, 243, 0.68);
  background: transparent;
  font: inherit;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
  transition:
    background 0.16s ease,
    color 0.16s ease;
}

.lang-switch .lang-switch__btn--my {
  min-width: 62px;
  font-family: var(--font-mm);
  font-size: 0.84rem;
  line-height: 1.2;
}

.lang-switch__btn:hover {
  color: #fff;
}

.lang-switch__btn.is-active {
  color: #052e22;
  background: linear-gradient(145deg, #8ef5d4, #34d399);
  box-shadow: 0 3px 10px -4px rgba(52, 211, 153, 0.8);
}

@keyframes header-pulse {
  0% {
    box-shadow: 0 0 0 0 currentColor;
  }
  70% {
    box-shadow: 0 0 0 6px rgba(0, 0, 0, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(0, 0, 0, 0);
  }
}

@media (max-width: 1080px) {
  .app-header {
    grid-template-columns: auto 1fr auto;
    gap: 14px;
  }

  .brand__subtitle {
    display: none;
  }

  .route-count,
  .tracking-pill {
    display: none;
  }
}

@media (max-width: 760px) {
  .app-header {
    grid-template-columns: 1fr auto;
    grid-template-areas:
      'brand actions'
      'search search';
    gap: 10px 12px;
    padding: 11px 14px 12px;
  }

  .brand {
    grid-area: brand;
  }

  .brand__mark {
    width: 38px;
    height: 38px;
    border-radius: 12px;
  }

  .brand__title {
    font-size: 0.95rem;
  }

  .search {
    grid-area: search;
    height: 42px;
  }

  .header-actions {
    grid-area: actions;
  }

  .search__hint {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tracking-pill--simulated .tracking-pill__dot,
  .tracking-pill--live .tracking-pill__dot {
    animation: none;
  }
}
</style>
