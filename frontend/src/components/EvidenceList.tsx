import { useEffect, useState } from 'react'
import { describeError } from '../lib/api'
import { communityApi } from '../lib/community'
import { formatDateTime } from '../lib/format'
import { VOTE_LABELS, type Vote } from '../types'
import { ProofPhotos } from './ProofPhotos'

/** Photos people attached to their votes. Only fetched when the report has votes at all. */
export function EvidenceList({
  reportId,
  totalVotes,
  version,
}: {
  reportId: number
  totalVotes: number
  version: string
}) {
  const [items, setItems] = useState<Vote[]>([])
  const [next, setNext] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    if (totalVotes === 0) return
    let cancelled = false
    communityApi
      .evidence(reportId)
      .then((answer) => {
        if (cancelled) return
        setItems(answer.results)
        setNext(answer.next ? 2 : null)
        setError('')
      })
      .catch((e) => !cancelled && setError(describeError(e).message))
    return () => {
      cancelled = true
    }
    // `version` changes whenever the votes change, so the list refreshes after you vote.
  }, [reportId, totalVotes, version])

  async function more() {
    if (!next) return
    setLoadingMore(true)
    try {
      const answer = await communityApi.evidence(reportId, next)
      setItems((old) => [...old, ...answer.results])
      setNext(answer.next ? next + 1 : null)
    } catch (e) {
      setError(describeError(e).message)
    } finally {
      setLoadingMore(false)
    }
  }

  if (totalVotes === 0 || (items.length === 0 && !error)) return null
  return (
    <section aria-labelledby="evidence-heading" className="rounded-xl border border-slate-200 bg-surface p-5 shadow-sm">
      <h2 id="evidence-heading" className="font-display text-lg font-bold text-slate-900">
        Photo evidence
      </h2>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <ul className="mt-3 divide-y divide-slate-100">
        {items.map((vote) => (
          <li key={vote.id} className="py-3 first:pt-0 last:pb-0">
            <p className="text-sm text-slate-800">
              <span className="font-semibold">{vote.user.display_name}</span> said{' '}
              <span className="font-semibold">{VOTE_LABELS[vote.kind]}</span>
              <span className="text-slate-500"> on {formatDateTime(vote.updated_at)}</span>
            </p>
            <ProofPhotos images={vote.images} label={`Evidence from ${vote.user.display_name}`} />
          </li>
        ))}
      </ul>
      {next && (
        <button
          type="button"
          onClick={more}
          disabled={loadingMore}
          className="mt-3 text-sm font-medium text-civic-600 underline underline-offset-4"
        >
          {loadingMore ? 'Loading...' : 'Show more'}
        </button>
      )}
    </section>
  )
}
