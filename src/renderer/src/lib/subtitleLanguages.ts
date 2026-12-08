import { useI18n } from '@renderer/contexts/I18nContext'
import { useMemo } from 'react'

/** Languages Udemy commonly has subtitles in, as ISO 639-1 codes. */
export const SUBTITLE_LANGUAGES = [
  'ar',
  'bg',
  'bn',
  'cs',
  'da',
  'de',
  'el',
  'en',
  'es',
  'fa',
  'fi',
  'fr',
  'he',
  'hi',
  'hr',
  'hu',
  'id',
  'it',
  'ja',
  'ko',
  'ms',
  'nb',
  'nl',
  'pl',
  'pt',
  'ro',
  'ru',
  'sk',
  'sr',
  'sv',
  'th',
  'tr',
  'uk',
  'ur',
  'vi',
  'zh'
]

/** The language names in the app's own language. */
export function useLanguageName(): (code: string) => string {
  const { currentLocale } = useI18n()
  return useMemo(() => {
    const uiLanguage = currentLocale === 'Greek' ? 'el' : 'en'
    let names: Intl.DisplayNames | null = null
    try {
      names = new Intl.DisplayNames([uiLanguage, 'en'], { type: 'language' })
    } catch {
      names = null
    }
    return (code: string): string => names?.of(code) ?? code
  }, [currentLocale])
}

/** "All languages", or the chosen languages by name. */
export function useSubtitleSummary(): (codes: string[]) => string {
  const { t } = useI18n()
  const nameOf = useLanguageName()
  const s = t.views.settings.subtitles
  return (codes: string[]): string => {
    if (codes.length === 0) return s.all
    const names = codes.map(nameOf).sort((a, b) => a.localeCompare(b))
    if (names.length <= 3) return names.join(', ')
    return String(
      t('views.settings.subtitles.more', {
        list: names.slice(0, 2).join(', '),
        count: names.length - 2
      })
    )
  }
}
