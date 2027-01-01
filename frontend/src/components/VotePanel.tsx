import { ShieldQuestion } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { describeError } from '../lib/api'
import { communityApi } from '../lib/community'
import { MAX_PROOF_PHOTOS } from '../lib/photos'
import { reportsApi } from '../lib/reports'
import { VOTE_KINDS, VOTE_LABELS, type ReportDetail, type VoteKind } from '../types'
import { primaryButton, secondaryButton } from './FormControls'
import { PhotoPicker } from './PhotoPicker'
import { ProofPhotos } from './ProofPhotos'

const HELP: Record<VoteKind, string> = {
  STILL_EXISTS: 'You saw the problem and it is still there.',
  ALREADY_FIXED: 'The problem has been fixed.',
  INCORRECT: 'This report is wrong or the problem is not there.',
}

/**
 * "Is this still a problem?" Anyone logged in (except the reporter) can give evidence. A vote never changes the
 * report's status: moderators read the counts and decide.
 */
export function VotePanel({ report, onChanged }: { report: ReportDetail; onChanged: (report: ReportDetail) => void }) {
  const { user } = useAuth()
  const mine = report.community.my_vote
  const [choice, setChoice] = useState<VoteKind | null>(mine?.kind ?? null)
  const [files, setFiles] = useState<File[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const counts = report.vote_counts
  const total = VOTE_KINDS.reduce((sum, k) => sum + counts[k], 0)
  const canVote = report.community.can_vote

  // Photos already on my vote count towards the limit, unless a different answer will remove them.
  const keeping = mine && choice === mine.kind ? mine.images.length : 0
  const room = MAX_PROOF_PHOTOS - keeping
  const changesAnswer = Boolean(mine && choice && choice !== mine.kind)
  const changed = choice !== null && (choice !== mine?.kind || files.length > 0)

  async function refresh() {
    onChanged(await reportsApi.get(report.id))
  }

  async function save() {
    if (!choice) return
    setSaving(true)
    setError('')
    try {
      await communityApi.vote(report.id, choice, files)
      setFiles([])
      await refresh()
    } catch (e) {
      const { message, fields } = describeError(e)
      setError(fields.images || fields.kind || message)
    } finally {
      setSaving(false)
    }
  }

  async function withdraw() {
    setSaving(true)
    setError('')
    try {
      await communityApi.withdrawVote(report.id)
      setChoice(null)
      setFiles([])
      await refresh()
    } catch (e) {
      setError(describeError(e).message)
    } finally {
      setSaving(false)
    }
  }

  let closedReason = ''
  if (!canVote) {
    if (!user) closedReason = 'login'
    else if (user.id === report.reporter.id) closedReason = 'You cannot verify your own report.'
    else if (report.status === 'REJECTED') closedReason = 'Voting is closed because this report was rejected.'
  }

  return (
    <section aria-labelledby="verify-heading" className="rounded-xl border border-slate-200 bg-surface p-5 shadow-sm">
      <h2 id="verify-heading" className="flex items-center gap-2 font-display text-lg font-bold text-slate-900">
        <ShieldQuestion aria-hidden="true" size={18} className="text-civic-600" />
        Is this still a problem?
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        {total === 0
          ? 'Nobody has verified this report yet.'
          : `${total} ${total === 1 ? 'person has' : 'people have'} given evidence. Moderators use it to decide.`}
      </p>

      {canVote ? (
        <fieldset className="mt-4" disabled={saving}>
          <legend className="sr-only">Your answer</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {VOTE_KINDS.map((kind) => (
              <label
                key={kind}
                className={`cursor-pointer rounded-lg border p-3 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-civic-400 ${
                  choice === kind ? 'border-civic-500 bg-civic-300/20' : 'border-slate-300 bg-surface hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="vote"
                  value={kind}
                  checked={choice === kind}
                  onChange={() => setChoice(kind)}
                  className="sr-only"
                />
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-slate-900">{VOTE_LABELS[kind]}</span>
                  <span className="text-slate-600" aria-label={`${counts[kind]} votes`}>
                    {counts[kind]}
                  </span>
                </span>
                <span className="mt-1 block text-slate-600">{HELP[kind]}</span>
              </label>
            ))}
          </div>

          {choice && room > 0 && (
            <div className="mt-4">
              <PhotoPicker files={files} onChange={setFiles} max={room} optional label="Proof photos" />
            </div>
          )}
          {mine && keeping > 0 && <ProofPhotos images={mine.images} label="Your proof photos" />}
          {changesAnswer && mine && mine.images.length > 0 && (
            <p className="mt-2 text-sm text-amber-800">Changing your answer removes your earlier proof photos.</p>
          )}

          {error && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={save} disabled={!changed || saving} className={primaryButton}>
              {saving ? 'Saving...' : mine ? 'Update my answer' : 'Save my answer'}
            </button>
            {mine && (
              <button type="button" onClick={withdraw} disabled={saving} className={secondaryButton}>
                Withdraw my answer
              </button>
            )}
          </div>
        </fieldset>
      ) : (
        <>
          <ul className="mt-4 grid gap-2 sm:grid-cols-3" aria-label="Votes so far">
            {VOTE_KINDS.map((kind) => (
              <li
                key={kind}
                className="flex items-baseline justify-between rounded-lg border border-slate-200 p-3 text-sm"
              >
                <span className="font-semibold text-slate-900">{VOTE_LABELS[kind]}</span>
                <span className="text-slate-600">{counts[kind]}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-slate-600">
            {closedReason === 'login' ? (
              <>
                <Link to="/login" className="font-medium text-civic-600 underline underline-offset-4">
                  Log in
                </Link>{' '}
                to say whether this problem is still there.
              </>
            ) : (
              closedReason
            )}
          </p>
        </>
      )}
    </section>
  )
}
