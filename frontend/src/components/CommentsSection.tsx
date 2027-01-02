import { useI18n } from '../i18n/context'
import { EyeOff, MessageCircle } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { describeError } from '../lib/api'
import { communityApi } from '../lib/community'
import { formatDateTime } from '../lib/format'
import { MAX_COMMENT_LENGTH, MAX_PROOF_PHOTOS } from '../lib/photos'
import { type CommentItem, type Paginated, type ReportDetail } from '../types'
import { primaryButton } from './FormControls'
import { PhotoPicker } from './PhotoPicker'
import { ProofPhotos } from './ProofPhotos'

const smallButton =
  'inline-flex h-8 items-center rounded-md border border-slate-300 bg-surface px-3 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60'

function Comment({
  comment,
  onChanged,
  onDeleted,
}: {
  comment: CommentItem
  onChanged: (c: CommentItem) => void
  onDeleted: (id: number) => void
}) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const { permissions } = comment
  const authorName = comment.author.id === null ? t('report.anonymous') : comment.author.display_name

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError(describeError(e).message)
      setBusy(false)
    }
  }

  // Non-staff only get a placeholder for a hidden comment (the server also removes the text).
  const placeholder = comment.is_hidden && !comment.body && !permissions.can_unhide
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <p className="text-sm text-slate-600">
        <span className="font-semibold text-slate-900">{authorName}</span> ·{' '}
        {formatDateTime(comment.created_at)}
        {comment.is_hidden && !placeholder && (
          <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
            <EyeOff aria-hidden="true" size={12} />
            Hidden
            {comment.hidden_by ? ` by ${comment.hidden_by.display_name}` : ''}
          </span>
        )}
      </p>
      {placeholder ? (
        <p className="mt-1 text-sm italic text-slate-500">This comment was hidden by a moderator.</p>
      ) : (
        <>
          <p className="mt-1 whitespace-pre-wrap break-words text-slate-800">{comment.body}</p>
          <ProofPhotos images={comment.images} label={`Photos from ${authorName}`} />
        </>
      )}

      {(permissions.can_delete || permissions.can_hide || permissions.can_unhide) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {permissions.can_hide && (
            <button
              type="button"
              disabled={busy}
              className={smallButton}
              onClick={() =>
                run(async () => {
                  onChanged(await communityApi.hideComment(comment.id))
                  setBusy(false)
                })
              }
            >
              Hide
            </button>
          )}
          {permissions.can_unhide && (
            <button
              type="button"
              disabled={busy}
              className={smallButton}
              onClick={() =>
                run(async () => {
                  onChanged(await communityApi.unhideComment(comment.id))
                  setBusy(false)
                })
              }
            >
              Unhide
            </button>
          )}
          {permissions.can_delete && !confirming && (
            <button
              type="button"
              disabled={busy}
              className={`${smallButton} text-red-700`}
              onClick={() => setConfirming(true)}
            >
              Delete
            </button>
          )}
          {permissions.can_delete && confirming && (
            <span role="alertdialog" aria-label="Confirm delete" className="flex items-center gap-2 text-sm">
              Delete this comment?
              <button
                type="button"
                disabled={busy}
                className="inline-flex h-8 items-center rounded-md bg-red-700 px-3 font-medium text-white hover:bg-red-800 disabled:opacity-60"
                onClick={() =>
                  run(async () => {
                    await communityApi.deleteComment(comment.id)
                    onDeleted(comment.id)
                  })
                }
              >
                Yes, delete
              </button>
              <button type="button" className={smallButton} onClick={() => setConfirming(false)}>
                Keep
              </button>
            </span>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </li>
  )
}

/** Discussion under a report. */
export function CommentsSection({ report, onChanged }: { report: ReportDetail; onChanged: () => void }) {
  const { user } = useAuth()
  const [items, setItems] = useState<CommentItem[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState('')
  const [loadingMore, setLoadingMore] = useState(false)
  const [body, setBody] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [posting, setPosting] = useState(false)
  const [formError, setFormError] = useState('')

  // The count leaves out hidden comments, but staff must see them and an author can still delete their own hidden
  // comment, so anyone logged in asks. Anonymous visitors only ask when there is something visible.
  const shouldLoad = report.comments_count > 0 || user !== null

  function show(answer: Paginated<CommentItem>) {
    setItems(answer.results)
    setPage(1)
    setHasMore(Boolean(answer.next))
  }

  useEffect(() => {
    if (!shouldLoad) return
    let cancelled = false
    communityApi.comments(report.id).then(
      (answer) => {
        if (cancelled) return
        show(answer)
        setError('')
      },
      (e) => !cancelled && setError(describeError(e).message),
    )
    return () => {
      cancelled = true
    }
    // comments_count changes when comments are added or removed elsewhere, so reload then.
  }, [report.id, shouldLoad, report.comments_count, user?.id])

  async function more() {
    setLoadingMore(true)
    try {
      const answer = await communityApi.comments(report.id, page + 1)
      setItems((old) => [...old, ...answer.results])
      setPage(page + 1)
      setHasMore(Boolean(answer.next))
    } catch (e) {
      setError(describeError(e).message)
    } finally {
      setLoadingMore(false)
    }
  }

  async function post(event: FormEvent) {
    event.preventDefault()
    setPosting(true)
    setFormError('')
    try {
      await communityApi.addComment(report.id, body.trim(), files)
      setBody('')
      setFiles([])
      show(await communityApi.comments(report.id))
      onChanged() // refresh counts and the follow state (commenting follows the report)
    } catch (e) {
      const { message, fields } = describeError(e)
      setFormError(fields.body || fields.images || message)
    } finally {
      setPosting(false)
    }
  }

  function replace(updated: CommentItem) {
    setItems((old) => old.map((c) => (c.id === updated.id ? updated : c)))
    onChanged()
  }

  const visibleCount = report.comments_count
  return (
    <section aria-labelledby="comments-heading" className="rounded-lg border border-slate-200 bg-surface p-4">
      <h2 id="comments-heading" className="section-title flex items-center gap-2">
        <MessageCircle aria-hidden="true" size={18} className="text-civic-600" />
        Comments ({visibleCount})
      </h2>

      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {items.length > 0 ? (
        <ul className="mt-4 divide-y divide-slate-100">
          {items.map((c) => (
            <Comment
              key={c.id}
              comment={c}
              onChanged={replace}
              onDeleted={(id) => {
                setItems((old) => old.filter((x) => x.id !== id))
                onChanged()
              }}
            />
          ))}
        </ul>
      ) : (
        !error && <p className="mt-2 text-sm text-slate-600">No comments yet.</p>
      )}
      {hasMore && (
        <button
          type="button"
          onClick={more}
          disabled={loadingMore}
          className="mt-3 text-sm font-medium text-civic-600 underline underline-offset-4"
        >
          {loadingMore ? 'Loading...' : 'Show more comments'}
        </button>
      )}

      {report.community.can_comment ? (
        <form onSubmit={post} noValidate className="mt-5 space-y-3 border-t border-slate-100 pt-5">
          <label htmlFor="comment-body" className="block text-sm font-medium text-slate-800">
            Add a comment
          </label>
          <textarea
            id="comment-body"
            value={body}
            maxLength={MAX_COMMENT_LENGTH}
            onChange={(e) => setBody(e.target.value)}
            aria-invalid={formError ? true : undefined}
            className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-900 focus-visible:outline-2 focus-visible:outline-civic-400"
          />
          <p className="text-right text-xs text-slate-500">
            {body.length}/{MAX_COMMENT_LENGTH}
          </p>
          <PhotoPicker files={files} onChange={setFiles} max={MAX_PROOF_PHOTOS} optional label="Photos" />
          {formError && (
            <p role="alert" className="text-sm text-red-700">
              {formError}
            </p>
          )}
          <button type="submit" disabled={posting || body.trim() === ''} className={primaryButton}>
            {posting ? 'Posting...' : 'Post comment'}
          </button>
        </form>
      ) : (
        <p className="mt-5 border-t border-slate-100 pt-5 text-sm text-slate-600">
          {!user ? (
            <>
              <Link to="/login" className="font-medium text-civic-600 underline underline-offset-4">
                Log in
              </Link>{' '}
              to join the discussion.
            </>
          ) : (
            'Comments are closed because this report was rejected.'
          )}
        </p>
      )}
    </section>
  )
}
