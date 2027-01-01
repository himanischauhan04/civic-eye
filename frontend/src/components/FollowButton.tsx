import { Bell, BellRing } from 'lucide-react'
import { useState } from 'react'
import { describeError } from '../lib/api'
import { communityApi } from '../lib/community'
import type { ReportDetail } from '../types'

/** Follow or unfollow a report. Notifications for followers come in a later step; for now it fills "Following". */
export function FollowButton({ report }: { report: ReportDetail }) {
  const [state, setState] = useState({
    following: report.community.is_following,
    count: report.community.followers_count,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!report.community.can_follow) return null

  async function toggle() {
    setBusy(true)
    setError('')
    try {
      const answer = state.following ? await communityApi.unfollow(report.id) : await communityApi.follow(report.id)
      setState({ following: answer.is_following, count: answer.followers_count })
    } catch (e) {
      setError(describeError(e).message)
    } finally {
      setBusy(false)
    }
  }

  const Icon = state.following ? BellRing : Bell
  return (
    <div>
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-pressed={state.following}
        className={`inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-semibold disabled:opacity-60 ${
          state.following
            ? 'border-civic-500 bg-civic-300/20 text-civic-600'
            : 'border-slate-300 bg-surface text-slate-800 hover:bg-slate-100'
        }`}
      >
        <Icon aria-hidden="true" size={16} />
        <span>
          {state.following ? 'Following' : 'Follow'} <span className="font-normal text-slate-600">({state.count})</span>
        </span>
      </button>
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
