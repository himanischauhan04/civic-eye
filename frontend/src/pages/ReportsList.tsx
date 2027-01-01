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
import { STATUS_LABELS, type Category, type Paginated, type ReportStatus, type ReportSummary } from '../types'

const PAGE_SIZE = 20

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
  const title = mine ? 'My reports' : 'Reports'

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900">{title}</h1>
          <p className="mt-1 text-slate-600">
            {mine ? 'Everything you have reported.' : 'Problems reported by people in the community.'}
          </p>
        </div>
        <Link to="/reports/new" className={primaryButton}>
          <Plus aria-hidden="true" size={18} />
          Report a problem
        </Link>
      </div>

      <form
        onSubmit={submitSearch}
        role="search"
        className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-surface p-4 shadow-sm md:grid-cols-[2fr_1fr_1fr_1fr_auto] md:items-end"
      >
        <Field
          label="Search"
          type="search"
          placeholder="Title or description"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
        />
        <SelectField label="Category" value={category} onChange={(e) => update({ category: e.target.value })}>
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <SelectField label="Status" value={status} onChange={(e) => update({ status: e.target.value })}>
          <option value="">Any status</option>
          {(Object.keys(STATUS_LABELS) as ReportStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Sort by"
          value={ordering}
          onChange={(e) => update({ ordering: e.target.value === 'created_at' ? 'created_at' : '' })}
        >
          <option value="-created_at">Newest first</option>
          <option value="created_at">Oldest first</option>
        </SelectField>
        <button type="submit" className={secondaryButton}>
          Search
        </button>
        {user && !mine && (
          <label className="flex items-center gap-2 text-sm font-medium text-slate-800 md:col-span-full">
            <input
              type="checkbox"
              checked={following}
              onChange={(e) => update({ following: e.target.checked ? 'true' : '' })}
              className="size-4"
            />
            Following
          </label>
        )}
      </form>

      <div className="mt-6" aria-live="polite" aria-busy={loading}>
        {error ? (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
            {error}
          </p>
        ) : loading && !data ? (
          <p className="py-12 text-center text-slate-600">Loading reports...</p>
        ) : data && data.results.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-surface px-6 py-14 text-center">
            <SearchX aria-hidden="true" size={32} className="mx-auto text-slate-400" />
            {filtersActive ? (
              <>
                <h2 className="mt-3 font-display text-xl font-bold text-slate-900">No reports match these filters</h2>
                <p className="mt-1 text-slate-600">Try a different search, or clear the filters.</p>
                <button
                  type="button"
                  className={`${secondaryButton} mt-5`}
                  onClick={() => setParams(new URLSearchParams())}
                >
                  Clear filters
                </button>
              </>
            ) : (
              <>
                <h2 className="mt-3 font-display text-xl font-bold text-slate-900">
                  {mine ? 'You have not reported anything yet' : 'No reports yet'}
                </h2>
                <p className="mt-1 text-slate-600">See a problem nearby? Add the first report.</p>
                <Link to="/reports/new" className={`${primaryButton} mt-5`}>
                  Report a problem
                </Link>
              </>
            )}
          </div>
        ) : (
          data && (
            <>
              <p className="mb-3 text-sm text-slate-600">
                {data.count} {data.count === 1 ? 'report' : 'reports'}
              </p>
              <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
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
