import {
  Camera,
  CircleCheck,
  CircleHelp,
  LifeBuoy,
  List,
  LocateFixed,
  Map as MapIcon,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CategoryIcon } from '../components/CategoryIcon'
import { CivicMapCard } from '../components/CivicMapCard'
import { primaryButton, secondaryButton } from '../components/FormControls'
import { KpiCards } from '../components/KpiCards'
import { ReportCard } from '../components/ReportCard'
import { Section } from '../components/Section'
import { useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import { reportsApi } from '../lib/reports'
import type { Category, PublicStats, ReportSummary } from '../types'

const STEPS: { n: 1 | 2 | 3; Icon: LucideIcon }[] = [
  { n: 1, Icon: Camera },
  { n: 2, Icon: Users },
  { n: 3, Icon: CircleCheck },
]

const EXPLORE: { to: string; key: 'reports' | 'map' | 'faq' | 'contact'; Icon: LucideIcon }[] = [
  { to: '/reports', key: 'reports', Icon: List },
  { to: '/map', key: 'map', Icon: MapIcon },
  { to: '/faq', key: 'faq', Icon: CircleHelp },
  { to: '/contact', key: 'contact', Icon: LifeBuoy },
]

const pill =
  'inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-surface px-3.5 text-sm font-medium text-slate-700 transition-colors hover:border-civic-500 hover:text-civic-600'

/** A civic dashboard in light, calm colours: status line, title, live numbers, quick filters, feed, explore links. */
export function Home() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [stats, setStats] = useState<PublicStats | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [recent, setRecent] = useState<ReportSummary[] | null>(null) // null = loading
  const [locating, setLocating] = useState(false)
  const [locationError, setLocationError] = useState(false)

  useEffect(() => {
    let cancelled = false
    reportsApi
      .stats()
      .then((s) => !cancelled && setStats(s))
      .catch(() => undefined) // the cards keep their dashes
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

  function goNearMe() {
    setLocationError(false)
    if (!navigator.geolocation) return setLocationError(true)
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false)
        navigate(`/map?lat=${coords.latitude.toFixed(5)}&lng=${coords.longitude.toFixed(5)}&zoom=16`)
      },
      () => {
        setLocating(false)
        setLocationError(true)
      },
      { timeout: 10000 },
    )
  }

  return (
    <div>
      {/* The hero band: full width, a quiet tinted surface and a bottom border, so it reads as the page header. */}
      <div className="hero-band border-b">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 md:py-12">
          <div className="grid items-center gap-4 md:grid-cols-[1.4fr_1fr] md:gap-8">
          <header className="text-center md:text-left">
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-surface px-3 py-1 text-xs font-medium text-slate-600">
              <span aria-hidden="true" className="size-2 rounded-full bg-civic-500" />
              {t('home.status')}
            </p>
            <h1 className="page-title mt-4 text-[2rem]! md:text-5xl!">{t('home.title')}</h1>
            <p className="mx-auto mt-4 max-w-2xl md:mx-0 text-base leading-relaxed text-slate-600 md:text-lg">
              {t('home.subtitle')}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5 md:justify-start">
              <Link to="/reports/new" className={primaryButton}>
                {t('nav.report')}
              </Link>
              <Link to="/map" className={secondaryButton}>
                {t('home.openMap')}
              </Link>
            </div>
          </header>
            <CivicMapCard />
          </div>
          <div className="mx-auto mt-8 max-w-4xl md:mt-10">
            <KpiCards stats={stats} />
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-6 sm:pb-10">
        <Section id="browse-heading" title={t('home.browse.title')} lead={t('home.browse.lead')} first>
          <ul className="flex flex-wrap gap-2">
            <li>
              <Link to="/reports" className={pill}>
                {t('home.pill.all')}
              </Link>
            </li>
            <li>
              <Link to="/reports?status=PENDING" className={pill}>
                {t('home.pill.pending')}
              </Link>
            </li>
            <li>
              <Link to="/reports?status=RESOLVED" className={pill}>
                {t('home.pill.solved')}
              </Link>
            </li>
            <li>
              <button type="button" onClick={goNearMe} disabled={locating} className={`${pill} disabled:opacity-60`}>
                <LocateFixed aria-hidden="true" size={15} />
                {locating ? t('home.near.busy') : t('home.pill.near')}
              </button>
            </li>
          </ul>
          {locationError && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {t('home.near.error')}
            </p>
          )}
          {categories.length > 0 && (
            <div className="mt-5">
              <h3 className="text-sm font-semibold text-slate-900">{t('home.byCategory')}</h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {categories.map((c) => (
                  <li key={c.id}>
                    <Link to={`/reports?category=${c.slug}`} className={pill}>
                      <CategoryIcon name={c.icon} size={15} className="text-civic-600" />
                      {c.name}
                      {stats && <span className="meta-text tabular-nums">{stats.by_category?.[c.slug] ?? 0}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Section>

        <Section
          id="recent-heading"
          title={t('home.recent')}
          lead={t('home.recent.lead')}
          action={
            <Link to="/reports" className="text-civic-600 hover:underline">
              {t('home.viewAll')}
            </Link>
          }
        >
          {recent && recent.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-600">
              {t('home.recentEmpty')}
            </p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(recent ?? []).map((report) => (
                <li key={report.id}>
                  <ReportCard report={report} />
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="how-heading" title={t('home.how')} lead={t('home.how.lead')}>
          <ol className="grid gap-3 md:grid-cols-3">
            {STEPS.map(({ n, Icon }) => (
              <li key={n} className="lift flex items-start gap-3 rounded-lg border border-slate-200 bg-surface p-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-md bg-civic-500/10 text-civic-600">
                  <Icon aria-hidden="true" size={18} />
                </span>
                <div>
                  <h3 className="font-semibold text-slate-900">{t(`home.step${n}.title` as MessageKey)}</h3>
                  <p className="mt-1 text-sm leading-snug text-slate-600">{t(`home.step${n}.text` as MessageKey)}</p>
                </div>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="explore-heading" title={t('home.explore')}>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {EXPLORE.map(({ to, key, Icon }) => (
              <li key={key}>
                <Link
                  to={to}
                  className="lift flex h-full items-start gap-3 rounded-lg border border-slate-200 bg-surface p-4"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-md bg-civic-500/10 text-civic-600">
                    <Icon aria-hidden="true" size={18} />
                  </span>
                  <span>
                    <span className="block font-semibold text-slate-900">{t(`home.explore.${key}` as MessageKey)}</span>
                    <span className="mt-0.5 block text-sm leading-snug text-slate-600">
                      {t(`home.explore.${key}Text` as MessageKey)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  )
}
