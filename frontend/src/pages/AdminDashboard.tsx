import { useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useAuth } from '../auth/context'
import { SelectField } from '../components/FormControls'
import { Pagination } from '../components/Pagination'
import { describeError } from '../lib/api'
import { adminApi } from '../lib/staff'
import { STATUS_LABELS, type AdminStats, type AdminUser, type Paginated, type ReportStatus, type Role } from '../types'

const ROLES: Role[] = ['citizen', 'moderator', 'admin']
const RANGES = [7, 30, 90]

function Tile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-sm">
      <p className="font-display text-3xl font-bold text-slate-900">{value}</p>
      <p className="text-sm text-slate-600">{label}</p>
    </div>
  )
}

function formatHours(hours: number | null): string {
  if (hours === null) return 'No data yet'
  return hours < 48 ? `${hours.toFixed(1)} hours` : `${(hours / 24).toFixed(1)} days`
}

function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

function Stats() {
  const [days, setDays] = useState(30)
  const [result, setResult] = useState<{ days: number; stats: AdminStats | null; error: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    adminApi
      .stats(days)
      .then((stats) => !cancelled && setResult({ days, stats, error: '' }))
      .catch((e) => !cancelled && setResult({ days, stats: null, error: describeError(e).message }))
    return () => {
      cancelled = true
    }
  }, [days])

  const stats = result?.stats ?? null
  if (result?.error)
    return (
      <p role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
        {result.error}
      </p>
    )
  if (!stats) return <p className="mt-6 text-slate-600">Loading...</p>

  return (
    <>
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Total reports" value={stats.total} />
        <Tile label="Resolved" value={stats.resolved_count} />
        <Tile label="Average time to resolve" value={formatHours(stats.average_resolution_hours)} />
        <Tile label="Users" value={stats.users.total} />
      </div>

      <section
        aria-labelledby="chart-heading"
        className="mt-6 rounded-xl border border-slate-200 bg-surface p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="chart-heading" className="font-display text-lg font-bold text-slate-900">
            New reports per day
          </h2>
          <div className="w-44">
            <SelectField label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {RANGES.map((d) => (
                <option key={d} value={d}>
                  Last {d} days
                </option>
              ))}
            </SelectField>
          </div>
        </div>
        <div
          className="mt-4 h-64"
          role="img"
          aria-label={`Bar chart of new reports per day over the last ${stats.days} days`}
        >
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={stats.per_day} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 12 }} minTickGap={24} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip labelFormatter={(l) => shortDate(String(l))} formatter={(v) => [v, 'Reports']} />
              <Bar dataKey="count" fill="#2f80ed" radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <section aria-labelledby="status-stats" className="rounded-xl border border-slate-200 bg-surface p-5 shadow-sm">
          <h2 id="status-stats" className="font-display text-lg font-bold text-slate-900">
            By status
          </h2>
          <dl className="mt-3 divide-y divide-slate-100">
            {(Object.keys(STATUS_LABELS) as ReportStatus[]).map((s) => (
              <div key={s} className="flex justify-between py-1.5">
                <dt className="text-slate-700">{STATUS_LABELS[s]}</dt>
                <dd className="font-semibold text-slate-900">{stats.by_status[s]}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="category-stats" className="rounded-xl border border-slate-200 bg-surface p-5 shadow-sm">
          <h2 id="category-stats" className="font-display text-lg font-bold text-slate-900">
            By category
          </h2>
          <dl className="mt-3 divide-y divide-slate-100">
            {stats.by_category.map((c) => (
              <div key={c.slug} className="flex justify-between py-1.5">
                <dt className="text-slate-700">{c.name}</dt>
                <dd className="font-semibold text-slate-900">{c.count}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </>
  )
}

function Users() {
  const { user: me } = useAuth()
  const [page, setPage] = useState(1)
  const [role, setRole] = useState<Role | ''>('')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<{ key: string; data: Paginated<AdminUser> | null; error: string } | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  const key = JSON.stringify([page, role, query])
  const data = result?.data ?? null
  const error = result && result.key === key ? result.error : ''

  useEffect(() => {
    let cancelled = false
    adminApi
      .users({ page, role, search: query })
      .then((d) => !cancelled && setResult({ key, data: d, error: '' }))
      .catch((e) => !cancelled && setResult({ key, data: null, error: describeError(e).message }))
    return () => {
      cancelled = true
    }
  }, [key, page, role, query])

  async function changeRole(target: AdminUser, next: Role) {
    setBusyId(target.id)
    setMessage(null)
    try {
      const updated = await adminApi.setRole(target.id, next)
      setResult((r) =>
        r && r.data
          ? { ...r, data: { ...r.data, results: r.data.results.map((u) => (u.id === updated.id ? updated : u)) } }
          : r,
      )
      setMessage({ ok: true, text: `${updated.display_name} is now ${updated.role}.` })
    } catch (e) {
      setMessage({ ok: false, text: describeError(e).message })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section aria-labelledby="users-heading" className="mt-8 rounded-xl border border-slate-200 bg-surface p-5 shadow-sm">
      <h2 id="users-heading" className="font-display text-lg font-bold text-slate-900">
        People and roles
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Moderators can review reports and change their status. Admins can also see this page and change roles.
      </p>
      <form
        role="search"
        className="mt-4 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          setPage(1)
          setQuery(search.trim())
        }}
      >
        <div className="min-w-56 flex-1">
          <label htmlFor="user-search" className="block text-sm font-medium text-slate-700">
            Search people
          </label>
          <input
            id="user-search"
            type="search"
            placeholder="Name or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="mt-1.5 block h-11 w-full rounded-lg border border-slate-300 bg-surface px-3.5 shadow-sm"
          />
        </div>
        <div className="w-44">
          <SelectField
            label="Role"
            value={role}
            onChange={(e) => {
              setPage(1)
              setRole(e.target.value as Role | '')
            }}
          >
            <option value="">Any role</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </SelectField>
        </div>
        <button
          type="submit"
          className="inline-flex h-11 items-center rounded-lg border border-slate-300 bg-surface px-5 font-semibold text-slate-800 hover:bg-slate-100"
        >
          Search
        </button>
      </form>

      <div aria-live="polite" className="mt-3 min-h-6">
        {message && (
          <p
            role={message.ok ? 'status' : 'alert'}
            className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}
          >
            {message.text}
          </p>
        )}
      </div>

      {error ? (
        <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
          {error}
        </p>
      ) : !data ? (
        <p className="mt-2 text-slate-600">Loading...</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Users and their roles</caption>
            <thead className="border-b border-slate-200 text-slate-600">
              <tr>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Person
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Reports
                </th>
                <th scope="col" className="py-2 font-medium">
                  Role
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.results.map((u) => {
                const isMe = me?.id === u.id
                return (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-4">
                      <span className="font-medium text-slate-900">{u.display_name}</span>
                      {!u.is_active && <span className="ml-2 text-xs text-slate-500">(deactivated)</span>}
                      <span className="block text-slate-600">{u.email}</span>
                    </td>
                    <td className="py-2.5 pr-4 text-slate-700">{u.reports_count}</td>
                    <td className="py-2.5">
                      <select
                        aria-label={`Role for ${u.display_name}`}
                        value={u.role}
                        disabled={isMe || busyId === u.id}
                        title={isMe ? 'You cannot change your own role. Ask another admin.' : undefined}
                        onChange={(e) => changeRole(u, e.target.value as Role)}
                        className="h-10 rounded-lg border border-slate-300 bg-surface px-2 disabled:opacity-60"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {data.results.length === 0 && <p className="py-4 text-slate-600">No people match.</p>}
        </div>
      )}
      {data && <Pagination page={page} count={data.count} pageSize={20} onPageChange={setPage} />}
    </section>
  )
}

export function AdminDashboard() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-bold text-slate-900">Admin dashboard</h1>
      <p className="mt-1 text-slate-600">How the platform is doing, and who can do what.</p>
      <Stats />
      <Users />
    </div>
  )
}
