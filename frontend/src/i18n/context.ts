import { createContext, useContext } from 'react'
import type { MessageKey } from './en'
import type { LanguageCode } from './languages'

export interface I18n {
  lang: LanguageCode
  setLang: (lang: LanguageCode) => void
  /** Translate a key. Missing words fall back to English, so a gap never shows a raw key. */
  t: (key: MessageKey, values?: Record<string, string | number>) => string
  formatDate: (iso: string, options?: Intl.DateTimeFormatOptions) => string
  formatNumber: (n: number) => string
}

export const I18nContext = createContext<I18n | null>(null)

export function useI18n() {
  const value = useContext(I18nContext)
  if (!value) throw new Error('useI18n must be used inside <I18nProvider>')
  return value
}
