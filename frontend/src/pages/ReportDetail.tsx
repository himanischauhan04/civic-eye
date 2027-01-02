import { useI18n } from '../i18n/context'
import { Calendar, MapPin, Pencil, Trash2, User as UserIcon } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CommentsSection } from '../components/CommentsSection'
import { EvidenceList } from '../components/EvidenceList'
import { FollowButton } from '../components/FollowButton'
import { VotePanel } from '../components/VotePanel'
import { CategoryIcon } from '../components/CategoryIcon'
import { Field } from '../components/Field'
import { MiniMap } from '../components/MiniMap'
import { PhotoManager } from '../components/PhotoManager'
import { primaryButton, SelectField, secondaryButton, TextAreaField } from '../components/FormControls'
import { PageMessage } from '../components/PageMessage'
import { StatusPanel } from '../components/StatusPanel'
import { StatusBadge } from '../components/StatusBadge'
import { useAuth } from '../auth/context'
import { ApiError, describeError } from '../lib/api'
import { formatCoordinates, formatDate, formatDateTime } from '../lib/format'
import { reportsApi } from '../lib/reports'
import { hasRole, STATUS_LABELS, type Category, type ReportDetail as Report } from '../types'

function Gallery({ report }: { report: Report }) {
  const [index, setIndex] = useState(0)
  // After a photo is removed the saved position may be past the end, so keep it inside the list.
  const shown = Math.min(index, report.images.length - 1)
  const image = report.images[shown]
  if (!image) return null
  return (
    <div>
      <div className="overflow-hidden rounded-lg bg-slate-900">
        <img
          src={image.url}
          alt={`Photo ${shown + 1} of ${report.images.length}: ${report.title}`}
          className="max-h-64 w-full object-contain"
        />
      </div>
      {report.images.length > 1 && (
        <ul className="mt-3 flex gap-2 overflow-x-auto" aria-label="Photos">
          {report.images.map((img, i) => (
            <li key={img.id}>
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Show photo ${i + 1}`}
                aria-current={i === shown}
                className={`size-12 overflow-hidden rounded-md border-2 ${i === shown ? 'border-civic-500' : 'border-transparent opacity-70 hover:opacity-100'}`}
              >
                <img src={img.url} alt="" className="size-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function History({ report }: { report: Report }) {
  const { t } = useI18n()
  return (
    <section aria-labelledby="history-heading" className="rounded-lg border border-slate-200 bg-surface p-4">
      <h2 id="history-heading" className="section-title">
        History
      </h2>
      <ol className="mt-4 space-y-5 border-l-2 border-slate-200 pl-5">
        {report.history.map((item, i) => (
          <li key={i} className="relative">
            <span
              aria-hidden="true"
              className="absolute -left-[1.6rem] top-1.5 size-3 rounded-full bg-civic-500 ring-4 ring-white"
            />
            <p className="font-medium text-slate-900">
              {item.old_status === '' ? 'Reported' : `Marked ${STATUS_LABELS[item.new_status].toLowerCase()}`}
            </p>
            <p className="text-sm text-slate-600">
              {item.changed_by ? `by ${item.changed_by.id === null ? t('report.anonymous') : item.changed_by.display_name} · ` : ''}
              {formatDateTime(item.changed_at)}
            </p>
            {item.note && <p className="mt-1 text-sm text-slate-700">{item.note}</p>}
          </li>
        ))}
      </ol>
    </section>
  )
}

function EditForm({
  report,
  onSaved,
  onCancel,
}: {
  report: Report
  onSaved: (r: Report) => void
  onCancel: () => void
}) {
  const [categories, setCategories] = useState<Category[]>([])
  const [title, setTitle] = useState(report.title)
  const [description, setDescription] = useState(report.description)
  const [category, setCategory] = useState(report.category.slug)
  const [address, setAddress] = useState(report.address)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    reportsApi
      .categories()
      .then(setCategories)
      .catch(() => setCategories([report.category]))
  }, [report.category])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setErrors({})
    setFormError('')
    try {
      onSaved(await reportsApi.update(report.id, { title, description, category, address }))
    } catch (e) {
      const { message, fields } = describeError(e)
      setFormError(message)
      setErrors(fields)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4 rounded-lg border border-slate-200 bg-surface p-4">
      <h2 className="section-title">Edit report</h2>
      <p className="text-sm text-slate-600">
        You can change the text and the photos while the report is pending. The place cannot be changed.
      </p>
      {formError && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {formError}
        </p>
      )}
      <Field
        label="Title"
        maxLength={120}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        error={errors.title}
      />
      <SelectField
        label="Category"
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        error={errors.category}
      >
        {categories.map((c) => (
          <option key={c.id} value={c.slug}>
            {c.name}
          </option>
        ))}
      </SelectField>
      <TextAreaField
        label="Description"
        maxLength={2000}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        error={errors.description}
      />
      <Field
        label="Address or landmark"
        maxLength={255}
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        error={errors.address}
      />
      <div className="flex gap-3">
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? 'Saving...' : 'Save changes'}
        </button>
        <button type="button" onClick={onCancel} className={secondaryButton}>
          Cancel
        </button>
      </div>
    </form>
  )
}

export function ReportDetail() {
  const { t } = useI18n()
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuth()
  // The latest answer, tagged with the report id it belongs to.
  const [loaded, setLoaded] = useState<{
    id: string
    report: Report | null
    failure: 'notfound' | 'error' | null
  } | null>(null)
  const [editing, setEditing] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [actionError, setActionError] = useState('')

  const userId = user?.id ?? null

  // Wait until we know who is logged in: a rejected report is hidden from anonymous visitors, so asking
  // before the session is restored would wrongly say "not found" to its owner or a moderator.
  useEffect(() => {
    if (authLoading) return
    let cancelled = false
    const wanted = id ?? ''
    reportsApi
      .get(wanted)
      .then((r) => !cancelled && setLoaded({ id: wanted, report: r, failure: null }))
      .catch((e) => {
        if (!cancelled)
          setLoaded({
            id: wanted,
            report: null,
            failure: e instanceof ApiError && e.status === 404 ? 'notfound' : 'error',
          })
      })
    return () => {
      cancelled = true
    }
  }, [id, authLoading, userId])

  const report = loaded && loaded.id === (id ?? '') ? loaded.report : null
  const failure = loaded && loaded.id === (id ?? '') ? loaded.failure : null
  const isLoading = authLoading || !loaded || loaded.id !== (id ?? '')

  // Re-read the report after a comment is posted or removed (counts and follow state change).
  async function refreshReport() {
    try {
      const fresh = await reportsApi.get(id ?? '')
      setLoaded({ id: id ?? '', report: fresh, failure: null })
    } catch {
      // keep what is on screen; a refresh will fix it
    }
  }

  async function handleDelete() {
    if (!report) return
    setDeleting(true)
    setActionError('')
    try {
      await reportsApi.remove(report.id)
      navigate('/my-reports', { replace: true })
    } catch (e) {
      setActionError(describeError(e).message)
      setDeleting(false)
    }
  }

  if (isLoading) return <PageMessage title="Loading..." />
  if (failure === 'notfound')
    return <PageMessage title="Report not found" text="It may have been removed, or you may not have access to it." />
  if (failure || !report)
    return (
      <PageMessage title="Something went wrong" text="Could not load this report. Refresh the page to try again." />
    )

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-5 sm:px-6">
      <p className="text-sm">
        <Link to="/reports" className="text-civic-600 underline underline-offset-4 hover:text-civic-500">
          All reports
        </Link>
      </p>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={report.status} />
            <span className="flex items-center gap-1.5 text-sm text-slate-600">
              <CategoryIcon name={report.category.icon} className="text-civic-600" />
              {report.category.name}
            </span>
          </div>
          <h1 className="page-title mt-2 break-words">{report.title}</h1>
        </div>
        {(report.permissions.can_edit || report.permissions.can_delete || report.community.can_follow) && !editing && (
          <div className="flex flex-wrap items-start gap-2">
            <FollowButton
              key={`${report.id}-${userId}-${report.community.is_following}-${report.community.followers_count}`}
              report={report}
            />
            {report.permissions.can_edit && (
              <button type="button" onClick={() => setEditing(true)} className={secondaryButton}>
                <Pencil aria-hidden="true" size={16} />
                Edit
              </button>
            )}
            {report.permissions.can_delete && (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className={`${secondaryButton} text-red-700`}
              >
                <Trash2 aria-hidden="true" size={16} />
                Delete
              </button>
            )}
          </div>
        )}
      </div>

      {confirmingDelete && (
        <div
          role="alertdialog"
          aria-labelledby="delete-title"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4"
        >
          <p id="delete-title" className="font-medium text-red-900">
            Delete this report and its photos? This cannot be undone.
          </p>
          {actionError && (
            <p role="alert" className="mt-2 text-sm text-red-800">
              {actionError}
            </p>
          )}
          <div className="mt-3 flex gap-3">
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="inline-flex h-10 items-center rounded-lg bg-red-700 px-4 font-semibold text-white hover:bg-red-800 disabled:opacity-60"
            >
              {deleting ? 'Deleting...' : 'Yes, delete report'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-surface px-4 font-semibold text-slate-800 hover:bg-slate-100"
            >
              Keep it
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="space-y-4">
          <Gallery report={report} />
          {editing && (
            <PhotoManager
              report={report}
              onChange={(updated) => setLoaded({ id: id ?? '', report: updated, failure: null })}
            />
          )}
          {editing ? (
            <EditForm
              report={report}
              onCancel={() => setEditing(false)}
              onSaved={(updated) => {
                setLoaded({ id: id ?? '', report: updated, failure: null })
                setEditing(false)
              }}
            />
          ) : (
            <section
              aria-labelledby="description-heading"
              className="rounded-lg border border-slate-200 bg-surface p-4"
            >
              <h2 id="description-heading" className="section-title">
                Description
              </h2>
              <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed text-slate-800">
                {report.description}
              </p>
            </section>
          )}
          {!editing && (
            <>
              <VotePanel
                key={`${report.id}-${userId}`}
                report={report}
                onChanged={(r) => setLoaded({ id: id ?? '', report: r, failure: null })}
              />
              <EvidenceList
                reportId={report.id}
                totalVotes={
                  report.vote_counts.STILL_EXISTS + report.vote_counts.ALREADY_FIXED + report.vote_counts.INCORRECT
                }
                version={JSON.stringify(report.vote_counts) + (report.community.my_vote?.updated_at ?? '')}
              />
              <CommentsSection report={report} onChanged={refreshReport} />
            </>
          )}
        </div>

        <aside className="space-y-4">
          <section aria-label="Details" className="rounded-lg border border-slate-200 bg-surface p-4">
            <dl className="space-y-3 text-sm">
              <div className="flex gap-3">
                <dt className="mt-0.5 text-slate-500">
                  <UserIcon aria-hidden="true" size={16} />
                  <span className="sr-only">Reported by</span>
                </dt>
                <dd className="text-slate-800">{report.reporter.id === null ? t('report.anonymous') : report.reporter.display_name}</dd>
              </div>
              <div className="flex gap-3">
                <dt className="mt-0.5 text-slate-500">
                  <Calendar aria-hidden="true" size={16} />
                  <span className="sr-only">Reported on</span>
                </dt>
                <dd className="text-slate-800">{formatDate(report.created_at)}</dd>
              </div>
              <div className="flex gap-3">
                <dt className="mt-0.5 text-slate-500">
                  <MapPin aria-hidden="true" size={16} />
                  <span className="sr-only">Location</span>
                </dt>
                <dd className="min-w-0 text-slate-800">
                  {report.address && <p className="break-words">{report.address}</p>}
                  <p className="text-slate-600">{formatCoordinates(report.latitude, report.longitude)}</p>
                </dd>
              </div>
            </dl>
          </section>
          <section aria-label="Map" className="rounded-lg border border-slate-200 bg-surface p-2.5">
            <MiniMap
              key={report.id}
              latitude={report.latitude}
              longitude={report.longitude}
              status={report.status}
              title={report.title}
            />
            <Link
              to={`/map?lat=${report.latitude}&lng=${report.longitude}&zoom=17`}
              className="mt-3 inline-block px-2 text-sm font-medium text-civic-600 underline underline-offset-4 hover:text-civic-500"
            >
              See on the full map
            </Link>
          </section>
          <StatusPanel
            key={report.status}
            report={report}
            isStaff={hasRole(user, 'moderator')}
            onChanged={(r) => setLoaded({ id: id ?? '', report: r, failure: null })}
          />
          <History report={report} />
        </aside>
      </div>
    </div>
  )
}
