import { Camera, CircleCheck, Users, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { CategoryIcon } from '../components/CategoryIcon'
import { primaryButton, secondaryButton } from '../components/FormControls'
import { ReportCard } from '../components/ReportCard'
import { StatsStrip } from '../components/StatsStrip'
import { useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import { reportsApi } from '../lib/reports'
import type { Category, ReportSummary } from '../types'

const STEPS: { n: 1 | 2 | 3; Icon: LucideIcon }[] = [
  { n: 1, Icon: Camera },
  { n: 2, Icon: Users },
  { n: 3, Icon: CircleCheck },
]

/** Light, calm start page: a short pitch, live numbers, the newest real reports, and how it works. */
export function Home() {
  const { user } = useAuth()
  const { t } = useI18n()
  const [categories, setCategories] = useState<Category[]>([])
  // null = still loading; [] = loaded and empty (or failed)
  const [recent, setRecent] = useState<ReportSummary[] | null>(null)

  useEffect(() => {
    let cancelled = false
    reportsApi
      .categories()
      .then((c) => !cancelled && setCategories(c))
      .catch(() => undefined)
    reportsApi
      .list({ page: 1 })
      .then((p) => !cancelled && setRecent(p.results.slice(0, 8)))
      .catch(() => !cancelled && setRecent([]))
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <section className="max-w-2xl">
        <h1 className="font-display text-2xl font-bold leading-tight text-slate-900 sm:text-3xl">{t('home.title')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">{t('home.lead')}</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {user ? (
            <>
              <p className="mr-2 w-full text-sm text-slate-700">{t('home.welcome', { name: user.display_name })}</p>
              <Link to="/reports/new" className={primaryButton}>
                {t('nav.report')}
              </Link>
              <Link to="/reports" className={secondaryButton}>
                {t('home.browse')}
              </Link>
            </>
          ) : (
            <>
              <Link to="/register" className={primaryButton}>
                {t('home.create')}
              </Link>
              <Link to="/login" className={secondaryButton}>
                {t('nav.login')}
              </Link>
            </>
          )}
        </div>
      </section>

      <div className="mt-6">
        <StatsStrip />
      </div>

      {categories.length > 0 && (
        <section className="mt-6" aria-labelledby="types-heading">
          <h2 id="types-heading" className="text-sm font-semibold text-slate-700">
            {t('home.categories')}
          </h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {categories.map((c) => (
              <li key={c.id}>
                <Link
                  to={`/reports?category=${c.slug}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-surface px-3 py-1 text-sm text-slate-700 hover:border-civic-400"
                >
                  <CategoryIcon name={c.icon} size={14} className="text-civic-600" />
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8" aria-labelledby="recent-heading">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="recent-heading" className="font-display text-lg font-bold text-slate-900">
            {t('home.recent')}
          </h2>
          <Link to="/reports" className="text-sm font-medium text-civic-600 hover:underline">
            {t('home.viewAll')}
          </Link>
        </div>
        {recent && recent.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-600">
            {t('home.recentEmpty')}
          </p>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(recent ?? []).map((report) => (
              <li key={report.id}>
                <ReportCard report={report} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8 border-t border-slate-200 pt-6" aria-labelledby="how-heading">
        <h2 id="how-heading" className="font-display text-lg font-bold text-slate-900">
          {t('home.how')}
        </h2>
        <ol className="mt-3 grid gap-4 md:grid-cols-3">
          {STEPS.map(({ n, Icon }) => (
            <li key={n} className="flex items-start gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-md bg-slate-100 text-civic-600">
                <Icon aria-hidden="true" size={16} />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{t(`home.step${n}.title` as MessageKey)}</h3>
                <p className="mt-0.5 text-sm leading-snug text-slate-600">{t(`home.step${n}.text` as MessageKey)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
