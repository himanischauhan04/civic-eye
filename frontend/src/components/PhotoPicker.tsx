import { ImagePlus, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react'

import { ALLOWED, MAX_BYTES, MAX_PHOTOS } from '../lib/photos'

interface PhotoPickerProps {
  files: File[]
  onChange: (files: File[]) => void
  error?: string
  /** How many photos at most (default: a report's 5). */
  max?: number
  /** True when photos are not required (proof on a vote or comment). Changes the hint text. */
  optional?: boolean
  label?: string
}

/** Choose up to 5 photos, see previews, remove one. The server re-checks everything. */
export function PhotoPicker({
  files,
  onChange,
  error,
  max = MAX_PHOTOS,
  optional = false,
  label = 'Photos',
}: PhotoPickerProps) {
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [problems, setProblems] = useState<string[]>([])

  const previews = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files])
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews])

  function handleSelect(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? [])
    event.target.value = '' // so choosing the same file again still triggers onChange
    const accepted: File[] = []
    const notes: string[] = []
    for (const file of chosen) {
      if (!ALLOWED.includes(file.type)) notes.push(`${file.name}: only JPEG, PNG or WebP photos are allowed.`)
      else if (file.size > MAX_BYTES) notes.push(`${file.name}: the photo is larger than 5 MB.`)
      else accepted.push(file)
    }
    const room = max - files.length
    if (accepted.length > room) notes.push(`You can add up to ${max} photos.`)
    setProblems(notes)
    onChange([...files, ...accepted.slice(0, Math.max(room, 0))])
  }

  function remove(index: number) {
    setProblems([])
    onChange(files.filter((_, i) => i !== index))
  }

  const messages = [...problems, ...(error ? [error] : [])]

  return (
    <div>
      <span className="block text-sm font-medium text-slate-700">
        {label}{' '}
        <span className="font-normal text-slate-500">
          ({optional ? `up to ${max}` : `1 to ${max}`}, JPEG, PNG or WebP, up to 5 MB each)
        </span>
      </span>
      <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
        {files.map((file, index) => (
          <li key={`${file.name}-${index}`} className="relative aspect-square overflow-hidden rounded-lg bg-slate-100">
            <img src={previews[index]} alt={`Preview of ${file.name}`} className="size-full object-cover" />
            <button
              type="button"
              onClick={() => remove(index)}
              aria-label={`Remove photo ${file.name}`}
              className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-ink-950/80 text-white hover:bg-ink-950"
            >
              <X aria-hidden="true" size={15} />
            </button>
          </li>
        ))}
        {files.length < max && (
          <li>
            <label
              htmlFor={inputId}
              className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 text-sm font-medium text-slate-600 hover:border-civic-500 hover:text-civic-600 focus-within:outline-2 focus-within:outline-civic-400"
            >
              <ImagePlus aria-hidden="true" size={22} />
              Add photos
            </label>
          </li>
        )}
      </ul>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        multiple
        accept={ALLOWED.join(',')}
        onChange={handleSelect}
        className="sr-only"
      />
      {messages.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-sm text-red-600" role="alert">
          {messages.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
