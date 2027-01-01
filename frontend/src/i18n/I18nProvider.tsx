import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { I18nContext, type I18n } from './context'
import { en } from './en'
import { DEFAULT_LANGUAGE, isLanguage, LANGUAGE_KEY, LANGUAGES, type LanguageCode } from './languages'

function readStoredLanguage(): LanguageCode {
  try {
    const value = localStorage.getItem(LANGUAGE_KEY)
    return isLanguage(value) ? value : DEFAULT_LANGUAGE
  } catch {
    return DEFAULT_LANGUAGE
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<LanguageCode>(readStoredLanguage)

  useEffect(() => {
    document.documentElement.lang = lang // screen readers and the browser's font choice follow this
  }, [lang])

  const setLang = useCallback((next: LanguageCode) => {
    setLangState(next)
    try {
      localStorage.setItem(LANGUAGE_KEY, next)
    } catch {
      // still works for this visit
    }
  }, [])

  const value = useMemo<I18n>(() => {
    const { messages, locale } = LANGUAGES[lang]
    return {
      lang,
      setLang,
      t: (key, values) => {
        const text = messages[key] || en[key]
        return values ? text.replace(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole)) : text
      },
      formatDate: (iso, options = { day: 'numeric', month: 'short', year: 'numeric' }) =>
        new Intl.DateTimeFormat(locale, options).format(new Date(iso)),
      formatNumber: (n) => new Intl.NumberFormat(locale).format(n),
    }
  }, [lang, setLang])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
