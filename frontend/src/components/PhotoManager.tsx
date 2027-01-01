import { ImagePlus, Trash2 } from 'lucide-react'
import { useId, useState, type ChangeEvent } from 'react'
import { describeError } from '../lib/api'
import { ALLOWED, MAX_BYTES, MAX_PHOTOS } from '../lib/photos'
import { reportsApi } from '../lib/reports'
import type { ReportDetail } from '../types'
import { secondaryButton } from './FormControls'

interface Props {
  report: ReportDetail
  /** Called with the report as the server now has it, after every add or remove. */
  onChange: (report: ReportDetail) => void
}

/**
 * Add and remove photos on a pending report. Unlike the text fields, each photo change happens at once:
 * pressing "Remove" or choosing files talks to the server straight away and the list updates from its answer.
 * The server decides what is allowed (1 to 5 photos, pending only); these checks only save a round trip.
 */
export function PhotoManager({ report, onChange }: Props) {
  const inputId = useId()
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState<number | null>(null) // id of the photo being removed
  const [problems, setProblems] = useState<string[]>([])
  const [done, setDone] = useState('')

  const count = report.images.length
  const room = MAX_PHOTOS - count

  async function run(action: () => Promise<ReportDetail>, success: string) {
    setBusy(true)
    setProblems([])
    setDone('')
    try {
      onChange(await action())
      setDone(success)
    } catch (e) {
      const { message, fields } = describeError(e)
      setProblems([fields.images ?? fields.detail ?? message])
    } finally {
      setBusy(false)
      setConfirming(null)
    }
  }

  function handleSelect(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? [])
    event.target.value = '' // so choosing the same file again still works
    setDone('')
    const notes: string[] = []
    const accepted: File[] = []
    for (const file of chosen) {
      if (!ALLOWED.includes(file.type)) notes.push(`${file.name}: only JPEG, PNG or WebP photos are allowed.`)
      else if (file.size > MAX_BYTES) notes.push(`${file.name}: the photo is larger than 5 MB.`)
      else accepted.push(file)
    }
    if (accepted.length > room) {
      notes.push(`You can add ${room} more ${room === 1 ? 'photo' : 'photos'}. Choose fewer.`)
    }
    setProblems(notes)
    // Nothing is sent if anything is wrong: the server would refuse the whole batch anyway.
    if (notes.length === 0 && accepted.length > 0) {
      void run(
        () => reportsApi.addImages(report.id, accepted),
        accepted.length === 1 ? 'Photo added.' : 'Photos added.',
      )
    }
  }

  return (
    <section
      aria-labelledby="photos-heading"
      aria-busy={busy}
      className="rounded-xl border border-slate-200 bg-surface p-5 shadow-sm"
    >
      <h2 id="photos-heading" className="font-display text-lg font-bold text-slate-900">
        Photos
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        {count} of {MAX_PHOTOS} photos. Changes here are saved straight away. A report needs at least one photo.
      </p>

      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
        {report.images.map((image, index) => (
          <li key={image.id} className="space-y-1.5">
            <div className="aspect-square overflow-hidden rounded-lg bg-slate-100">
              <img src={image.url} alt={`Photo ${index + 1}`} className="size-full object-cover" />
            </div>
            {confirming === image.id ? (
              <div className="flex gap-1.5" role="group" aria-label={`Remove photo ${index + 1}?`}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => reportsApi.removeImage(report.id, image.id), 'Photo removed.')}
                  className="h-8 flex-1 rounded-md bg-red-700 px-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                >
                  Yes, remove
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirming(null)}
                  className="h-8 flex-1 rounded-md border border-slate-300 px-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                >
                  Keep
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy || count <= 1}
                title={count <= 1 ? 'A report needs at least one photo. Add another first.' : undefined}
                onClick={() => setConfirming(image.id)}
                aria-label={`Remove photo ${index + 1}`}
                className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-transparent"
              >
                <Trash2 aria-hidden="true" size={14} />
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>

      <div className="mt-4">
        {room > 0 ? (
          <>
            <label htmlFor={inputId} className={`${secondaryButton} cursor-pointer ${busy ? 'opacity-60' : ''}`}>
              <ImagePlus aria-hidden="true" size={18} />
              Add photos ({room} more allowed)
            </label>
            <input
              id={inputId}
              type="file"
              multiple
              accept={ALLOWED.join(',')}
              disabled={busy}
              onChange={handleSelect}
              className="sr-only"
            />
          </>
        ) : (
          <p className="text-sm text-slate-600">
            This report has {MAX_PHOTOS} photos, the most it can have. Remove one to add another.
          </p>
        )}
      </div>

      {problems.length > 0 && (
        <ul role="alert" className="mt-3 space-y-0.5 text-sm text-red-600">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      <p role="status" className="mt-3 text-sm text-emerald-700">
        {done}
      </p>
    </section>
  )
}
