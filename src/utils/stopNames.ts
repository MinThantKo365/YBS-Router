import type { Lang } from '@/i18n/translations'
import type { YbsStop } from '@/types/ybs'

/** Name shown as the headline for a stop in the active language. */
export function stopPrimaryName(stop: YbsStop, lang: Lang): string {
  const preferred = lang === 'my' ? stop.nameMy : stop.nameEn
  const fallback = lang === 'my' ? stop.nameEn : stop.nameMy
  return (preferred || fallback || '').trim()
}

/** The other language's name, when it adds information. */
export function stopSecondaryName(stop: YbsStop, lang: Lang): string {
  const other = (lang === 'my' ? stop.nameEn : stop.nameMy).trim()
  if (!other) return ''
  return other === stopPrimaryName(stop, lang) ? '' : other
}
