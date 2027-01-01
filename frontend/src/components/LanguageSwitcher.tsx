import { Languages } from 'lucide-react'
import { useI18n } from '../i18n/context'
import { isLanguage, LANGUAGES, type LanguageCode } from '../i18n/languages'

/** A native <select>: keyboard, screen reader and phone pickers all work without extra code. */
export function LanguageSwitcher() {
  const { lang, setLang, t } = useI18n()
  return (
    <label className="relative flex h-8 items-center gap-1 rounded-lg border border-white/15 pl-2 pr-1 text-slate-200 transition-colors focus-within:border-white/40 hover:border-white/40">
      <Languages aria-hidden="true" size={15} />
      <span className="sr-only">{t('lang.label')}</span>
      <select
        value={lang}
        onChange={(e) => isLanguage(e.target.value) && setLang(e.target.value as LanguageCode)}
        className="cursor-pointer appearance-none bg-transparent py-1 pr-1 text-sm font-medium text-slate-100 outline-none"
      >
        {(Object.entries(LANGUAGES) as [LanguageCode, (typeof LANGUAGES)[LanguageCode]][]).map(([code, l]) => (
          <option key={code} value={code} className="bg-ink-900 text-white">
            {l.name}
          </option>
        ))}
      </select>
    </label>
  )
}
