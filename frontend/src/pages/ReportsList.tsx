import { Plus, SearchX } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { Field } from '../components/Field'
import { primaryButton, SelectField, secondaryButton } from '../components/FormControls'
import { Pagination } from '../components/Pagination'
import { ReportCard } from '../components/ReportCard'
import { describeError } from '../lib/api'
import { reportsApi, type ReportQuery } from '../lib/reports'
import { useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import type { Category, Paginated, ReportStatus, ReportSummary } from '../types'

const PAGE_SIZE = 20
const STATUSES: ReportStatus[] = ['PENDING', 'UNDER_REVIEW', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED']

/** Shows every report (mine=false) or only the logged-in user's reports (mine=true). */
export function ReportsList({ mine = false }: { mine?: boolean }) {
  // The filters live in the address bar (?category=pothole&page=2), so links, refresh and the Back button all work.
  const [params, setParams] = useSearchParams()
  const search = params.get('search') ?? ''
  const category = params.get('category') ?? ''
  const status = (params.get('status') ?? '') as ReportStatus | ''
  const ordering = params.get('ordering') === 'created_at' ? 'created_at' : '-created_at'
  const page = Math.max(1, Number(params.get('page')) || 1)
  const { user } = useAuth()
  const { t } = useI18n()
  // "Following" only makes sense when logged in (the server answers 401 to anonymous visitors).
  const following = params.get('following') === 'true' && user !== null

  const [searchText, setSearchText] = useState(search)
  const [lastSearch, setLastSearch] = useState(search)
  const [categories, setCategories] = useState<Category[]>([])
  // The newest answer from the server, tagged with the filters it answers (its "key").
  const [result, setResult] = useState<{ key: string; data: Paginated<ReportSummary> | null; error: string } | null>(
    null,
  )

  // If the address bar changes the search (Back button, "Clear filters"), copy it into the text box.
  if (search !== lastSearch) {
    setLastSearch(search)
    setSearchText(search)
  }

  const key = JSON.stringify([page, search, category, status, ordering, mine, following])
  const loading = result?.key !== key
  const data = result?.data ?? null // while a new page loads, the old one stays on screen
  const error = result && result.key === key ? result.error : ''

  useEffect(() => {
    reportsApi
      .categories()
      .then(setCategories)
      .catch(() => setCategories([]))
  }, [])

  useEffect(() => {
    let cancelled = false
    const query: ReportQuery = { page, search, category, status, ordering, mine, following }
    reportsApi
      .list(query)
      .then((answer) => !cancelled && setResult({ key, data: answer, error: '' }))
      .catch((e) => !cancelled && setResult({ key, data: null, error: describeError(e).message }))
    return () => {
      cancelled = true
    }
  }, [key, page, search, category, status, ordering, mine, following])

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page') // any filter change starts again from page 1
    setParams(next)
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    update({ search: searchText.trim() })
  }

  const filtersActive = Boolean(search || category || status || following)

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 sm:py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {mine ? t('list.titleMine') : t('list.title')}
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">{mine ? t('list.leadMine') : t('list.lead')}</p>
        </div>
        <Link to="/reports/new" className={primaryButton}>
          <Plus aria-hidden="true" size={18} />
          {t('nav.report')}
        </Link>
      </div>

      <form
        onSubmit={submitSearch}
        role="search"
        className="mt-4 grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-surface p-3 md:grid-cols-[2fr_1fr_1fr_1fr_auto] md:items-end"
      >
        <div className="col-span-2 md:col-span-1">
          <Field
            label={t('list.search')}
            type="search"
            placeholder={t('list.searchPlaceholder')}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </div>
        <SelectField label={t('list.category')} value={category} onChange={(e) => update({ category: e.target.value })}>
          <option value="">{t('list.allCategories')}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <SelectField label={t('list.status')} value={status} onChange={(e) => update({ status: e.target.value })}>
          <option value="">{t('list.anyStatus')}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`status.${s}` as MessageKey)}
            </option>
          ))}
        </SelectField>
        <SelectField
          label={t('list.sort')}
          value={ordering}
          onChange={(e) => update({ ordering: e.target.value === 'created_at' ? 'created_at' : '' })}
        >
          <option value="-created_at">{t('list.newest')}</option>
          <option value="created_at">{t('list.oldest')}</option>
        </SelectField>
        <button type="submit" className={`${secondaryButton} col-span-2 md:col-span-1`}>
          {t('list.search')}
        </button>
        {user && !mine && (
          <label className="flex items-center gap-2 text-sm font-medium text-slate-800 col-span-2 md:col-span-full">
            <input
              type="checkbox"
              checked={following}
              onChange={(e) => update({ following: e.target.checked ? 'true' : '' })}
              className="size-4"
            />
            {t('list.following')}
          </label>
        )}
      </form>

      <div className="mt-6" aria-live="polite" aria-busy={loading}>
        {error ? (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
            {error}
          </p>
        ) : loading && !data ? (
          <p className="py-12 text-center text-slate-600">{t('list.loading')}</p>
        ) : data && data.results.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-surface px-6 py-14 text-center">
            <SearchX aria-hidden="true" size={32} className="mx-auto text-slate-400" />
            {filtersActive ? (
              <>
                <h2 className="mt-3 font-display text-xl font-bold text-slate-900">{t('list.noMatch')}</h2>
                <p className="mt-1 text-slate-600">{t('list.noMatchHint')}</p>
                <button
                  type="button"
                  className={`${secondaryButton} mt-5`}
                  onClick={() => setParams(new URLSearchParams())}
                >
                  {t('list.clear')}
                </button>
              </>
            ) : (
              <>
                <h2 className="mt-3 font-display text-xl font-bold text-slate-900">
                  {mine ? t('list.emptyMine') : t('list.empty')}
                </h2>
                <p className="mt-1 text-slate-600">{t('list.emptyHint')}</p>
                <Link to="/reports/new" className={`${primaryButton} mt-5`}>
                  {t('nav.report')}
                </Link>
              </>
            )}
          </div>
        ) : (
          data && (
            <>
              <p className="mb-3 text-sm text-slate-600">
                {t(data.count === 1 ? 'list.count' : 'list.countMany', { n: data.count })}
              </p>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {data.results.map((report) => (
                  <li key={report.id}>
                    <ReportCard report={report} />
                  </li>
                ))}
              </ul>
              <Pagination
                page={page}
                count={data.count}
                pageSize={PAGE_SIZE}
                onPageChange={(p) => update({ page: p > 1 ? String(p) : '' })}
              />
            </>
          )
        )}
      </div>
    </div>
  )
}
