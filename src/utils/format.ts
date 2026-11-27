import type { Lang } from '@/i18n/translations'

/** Escape a value for interpolation into Leaflet popup HTML. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Human-friendly distance in the active language. */
export function formatDistance(meters: number | null | undefined, lang: Lang): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) return '—'
  const abs = Math.abs(meters)
  if (abs < 1000) {
    const rounded = Math.round(abs)
    return lang === 'my' ? `${rounded} မီတာ` : `${rounded} m`
  }
  const km = abs / 1000
  const value = km < 10 ? km.toFixed(1) : String(Math.round(km))
  return lang === 'my' ? `${value} ကီလိုမီတာ` : `${value} km`
}

export function formatCoord(value: number, digits = 6): string {
  if (!Number.isFinite(value)) return '—'
  return value.toFixed(digits)
}

export function formatSpeed(kph: number | null | undefined): string {
  if (kph === null || kph === undefined || !Number.isFinite(kph)) return '—'
  return String(Math.round(kph))
}

export function formatHeading(degrees: number | null | undefined): string {
  if (degrees === null || degrees === undefined || !Number.isFinite(degrees)) return '—'
  return `${Math.round(degrees)}°`
}

export function formatPercent(ratio: number): string {
  if (!Number.isFinite(ratio)) return '0%'
  return `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%`
}

export function formatTimeOfDay(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
  } catch {
    return '—'
  }
}

export function formatRelativeTime(timestamp: number, now: number, lang: Lang): string {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000))
  if (seconds < 5) return lang === 'my' ? 'ယခုလေးတင်' : 'just now'
  if (seconds < 60) return lang === 'my' ? `${seconds} စက္ကန့်က` : `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return lang === 'my' ? `${minutes} မိနစ်က` : `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  return lang === 'my' ? `${hours} နာရီက` : `${hours} h ago`
}
