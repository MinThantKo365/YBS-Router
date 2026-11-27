import { ref, watch } from 'vue'
import { messages, translate, type Lang, type TranslationKey } from '@/i18n/translations'

const STORAGE_KEY = 'ybs-router:language'

function detectInitialLanguage(): Lang {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (stored === 'en' || stored === 'my') return stored
  } catch {
    // Storage can be unavailable (private mode, embedded webviews).
  }

  if (typeof navigator !== 'undefined') {
    const languages = navigator.languages?.length
      ? navigator.languages
      : [navigator.language]
    if (languages.some((code) => code?.toLowerCase().startsWith('my'))) return 'my'
  }

  return 'en'
}

/** Module-level singleton: language is app-wide and persisted. */
const language = ref<Lang>(detectInitialLanguage())

function applyLanguage(value: Lang): void {
  try {
    document.documentElement.lang = value
  } catch {
    // Non-browser environment.
  }
}

applyLanguage(language.value)

watch(language, (value) => {
  applyLanguage(value)
  try {
    window.localStorage.setItem(STORAGE_KEY, value)
  } catch {
    // Ignore storage failures; the toggle still works for this session.
  }
})

export function useLocale() {
  function t(key: TranslationKey, vars?: Record<string, string | number>): string {
    return translate(language.value, key, vars)
  }

  function setLanguage(next: Lang): void {
    language.value = next
  }

  return {
    language,
    /** Convenience alias used by templates. */
    lang: language,
    t,
    setLanguage,
    messages,
  }
}
