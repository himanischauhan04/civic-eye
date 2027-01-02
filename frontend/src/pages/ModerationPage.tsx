import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Field } from '../components/Field'
import { SelectField, secondaryButton } from '../components/FormControls'
import { Pagination } from '../components/Pagination'
import { StatusBadge } from '../components/StatusBadge'
import { describeError } from '../lib/api'
import { formatAge } from '../lib/format'
import { reportsApi } from '../lib/reports'
import { moderationApi } from '../lib/staff'
import {
  STATUS_LABELS,
  type Category,
  type ModerationSummary,
  type Paginated,
  type ReportStatus,
  type ReportSummary,
} from '../types'

const STATUSES = Object.keys(STATUS_LABELS) as ReportStatus[]

/** The moderators' work list. Oldest reports come first so nothing waits forever. */
export function ModerationPage() {
  const [params, setParams] = useSearchParams()
  const search = params.get('search') ?? ''
  const category = params.get('category') ?? ''
  const status = (params.get('status') ?? '') as ReportStatus | ''
  const ordering = params.get('ordering') === '-created_at' ? '-created_at' : 'created_at'
  const page = Math.max(1, Number(params.get('page')) || 1)

  const [searchText, setSearchText] = useState(search)
  const [lastSearch, setLastSearch] = useState(search)
  const [categories, setCategories] = useState<Category[]>([])
  const [summary, setSummary] = useState<ModerationSummary | null>(null)
  const [result, setResult] = useState<{ key: string; data: Paginated<ReportSummary> | null; error: string } | null>(
    null,
  )

  if (search !== lastSearch) {
    setLastSearch(search)
    setSearchText(search)
  }

  const key = JSON.stringify([page, search, category, status, ordering])
  const loading = result?.key !== key
  const data = result?.data ?? null
  const error = result && result.key === key ? result.error : ''

  useEffect(() => {
    reportsApi
      .categories()
      .then(setCategories)
      .catch(() => setCategories([]))
    moderationApi
      .summary()
      .then(setSummary)
      .catch(() => setSummary(null))
  }, [])

  useEffect(() => {
    let cancelled = false
    moderationApi
      .queue({ page, search, category, status, ordering })
      .then((answer) => !cancelled && setResult({ key, data: answer, error: '' }))
      .catch((e) => !cancelled && setResult({ key, data: null, error: describeError(e).message }))
    return () => {
      cancelled = true
    }
  }, [key, page, search, category, status, ordering])

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(params)
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value)
      else next.delete(name)
    }
    if (!('page' in changes)) next.delete('page')
    setParams(next)
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    update({ search: searchText.trim() })
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="page-title">Moderation</h1>
      <p className="mt-1 text-slate-600">
        {summary?.oldest_pending_at
          ? `The oldest pending report was sent ${formatAge(summary.oldest_pending_at)}.`
          : 'Review reports and move them through the workflow.'}
      </p>

      {summary && (
        <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" aria-label="Reports by status">
          {STATUSES.map((s) => (
            <li key={s}>
              <button
                type="button"
                aria-pressed={status === s}
                onClick={() => update({ status: status === s ? '' : s })}
                className={`w-full rounded-xl border p-3 text-left shadow-sm transition-colors ${
                  status === s ? 'border-civic-600 bg-civic-600 text-white' : 'border-slate-200 bg-surface hover:bg-slate-50'
                }`}
              >
                <span className={`block font-display text-2xl font-bold ${status === s ? 'text-white' : 'text-slate-900'}`}>{summary.by_status[s]}</span>
                <span className={`block text-sm ${status === s ? 'text-white' : 'text-slate-600'}`}>{STATUS_LABELS[s]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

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
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Sort by"
          value={ordering}
          onChange={(e) => update({ ordering: e.target.value === '-created_at' ? '-created_at' : '' })}
        >
          <option value="created_at">Oldest first</option>
          <option value="-created_at">Newest first</option>
        </SelectField>
        <button type="submit" className={secondaryButton}>
          Search
        </button>
      </form>

      <div className="mt-6" aria-live="polite" aria-busy={loading}>
        {error ? (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
            {error}
          </p>
        ) : !data ? (
          <p className="text-slate-600">Loading...</p>
        ) : data.results.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-surface p-8 text-center text-slate-600">
            No reports match these filters.
          </p>
        ) : (
          <>
            <p className="mb-3 text-sm text-slate-600">
              {data.count} report{data.count === 1 ? '' : 's'}
            </p>
            <ul
              className={`divide-y divide-slate-200 rounded-xl border border-slate-200 bg-surface shadow-sm ${loading ? 'opacity-60' : ''}`}
            >
              {data.results.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                  <StatusBadge status={r.status} />
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/reports/${r.id}`}
                      className="font-medium text-slate-900 underline-offset-4 hover:text-civic-600 hover:underline"
                    >
                      {r.title}
                    </Link>
                    <p className="text-sm text-slate-600">
                      {r.category.name} by {r.reporter.display_name}
                    </p>
                  </div>
                  <span
                    className="text-sm text-slate-600"
                    title="Votes: still exists / already fixed / incorrect"
                    aria-label={`Votes: ${r.vote_counts.STILL_EXISTS} still exists, ${r.vote_counts.ALREADY_FIXED} already fixed, ${r.vote_counts.INCORRECT} incorrect`}
                  >
                    {r.vote_counts.STILL_EXISTS} / {r.vote_counts.ALREADY_FIXED} / {r.vote_counts.INCORRECT}
                  </span>
                  <span className="text-sm text-slate-600">{formatAge(r.created_at)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {data && (
        <Pagination page={page} count={data.count} pageSize={20} onPageChange={(p) => update({ page: String(p) })} />
      )}
    </div>
  )
}
