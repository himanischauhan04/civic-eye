import { ShieldCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { describeError } from '../lib/api'
import { reportsApi } from '../lib/reports'
import { STATUS_LABELS, type ReportDetail, type ReportStatus } from '../types'
import { primaryButton, SelectField, TextAreaField } from './FormControls'

const FINISHED: ReportStatus[] = ['RESOLVED', 'REJECTED']
const MAX_NOTE = 500

/**
 * "Change status" box for moderators and admins. The server decides which moves are allowed
 * (`permissions.allowed_next_statuses`); this component only shows what the server offered.
 */
export function StatusPanel({
  report,
  isStaff,
  onChanged,
}: {
  report: ReportDetail
  isStaff: boolean
  onChanged: (report: ReportDetail) => void
}) {
  const options = report.permissions.allowed_next_statuses
  const [chosen, setChosen] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  if (!isStaff) return null

  const heading = (
    <h2 id="status-heading" className="flex items-center gap-2 font-display text-lg font-bold text-slate-900">
      <ShieldCheck aria-hidden="true" size={18} className="text-civic-600" />
      Change status
    </h2>
  )

  if (options.length === 0) {
    return (
      <section aria-labelledby="status-heading" className="rounded-xl border border-slate-200 bg-surface p-5 shadow-sm">
        {heading}
        <p className="mt-2 text-sm text-slate-600">
          {FINISHED.includes(report.status)
            ? 'Only an admin can reopen this report.'
            : 'You cannot change the status of this report.'}
        </p>
      </section>
    )
  }

  // If the chosen move is no longer on offer (the report changed), fall back to the first one.
  const selected = (options.includes(chosen as ReportStatus) ? chosen : options[0]) as ReportStatus
  const reopening = FINISHED.includes(report.status)
  const noteRequired = selected === 'REJECTED' || reopening

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setFieldErrors({})
    try {
      const updated = await reportsApi.changeStatus(report.id, selected, note.trim())
      setNote('')
      setChosen('')
      onChanged(updated)
    } catch (e) {
      const { message, fields } = describeError(e)
      setFieldErrors(fields)
      setError(Object.keys(fields).length ? '' : message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-labelledby="status-heading" className="rounded-xl border border-civic-300 bg-surface p-5 shadow-sm">
      {heading}
      <form onSubmit={submit} className="mt-3 space-y-3" noValidate>
        <SelectField
          label={reopening ? 'Reopen as' : 'Move to'}
          value={selected}
          onChange={(e) => setChosen(e.target.value)}
          error={fieldErrors.status}
        >
          {options.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </SelectField>
        <TextAreaField
          label={noteRequired ? 'Note (required)' : 'Note (optional)'}
          hint="Everyone who can see this report will read the note in its history."
          maxLength={MAX_NOTE}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          error={fieldErrors.note}
          rows={3}
          style={{ minHeight: '5rem' }}
        />
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? 'Saving...' : 'Save status'}
        </button>
      </form>
    </section>
  )
}
