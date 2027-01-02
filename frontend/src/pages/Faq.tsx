import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'

const COUNT = 9

/** Questions and answers as an accordion: each question is a button that shows or hides its answer. */
export function Faq() {
  const { t } = useI18n()
  const [open, setOpen] = useState<number | null>(1)
  return (
    <div className="page max-w-3xl!">
      <h1 className="page-title">{t('faq.title')}</h1>
      <p className="mt-2 text-base text-slate-600">{t('faq.lead')}</p>

      <ul className="mt-6 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-surface">
        {Array.from({ length: COUNT }, (_, i) => i + 1).map((n) => {
          const isOpen = open === n
          return (
            <li key={n}>
              <h2>
                <button
                  type="button"
                  id={`faq-q${n}`}
                  aria-expanded={isOpen}
                  aria-controls={`faq-a${n}`}
                  onClick={() => setOpen(isOpen ? null : n)}
                  className="flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left font-semibold text-slate-900 hover:bg-slate-50"
                >
                  {t(`faq.q${n}` as MessageKey)}
                  <ChevronDown
                    aria-hidden="true"
                    size={18}
                    className={`shrink-0 text-slate-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              </h2>
              <div id={`faq-a${n}`} role="region" aria-labelledby={`faq-q${n}`} hidden={!isOpen}>
                <p className="px-4 pb-4 leading-relaxed text-slate-600">{t(`faq.a${n}` as MessageKey)}</p>
              </div>
            </li>
          )
        })}
      </ul>

      <p className="mt-6 text-sm text-slate-600">
        {t('faq.stillNeed')}{' '}
        <Link to="/contact" className="font-medium text-civic-600 hover:underline">
          {t('faq.contactLink')}
        </Link>
      </p>
    </div>
  )
}
