import { useId, type InputHTMLAttributes } from 'react'

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string
  /** "dark" for inputs on the dark glass cards; "light" (default) for normal pages. */
  variant?: 'light' | 'dark'
}

// Border colours are kept in separate entries so only ONE border colour class is ever applied.
const STYLES = {
  light: {
    label: 'text-slate-700',
    input: 'bg-surface text-slate-900 focus:outline-brand-600',
    border: 'border-slate-300',
    borderError: 'border-red-500',
    error: 'text-red-600',
  },
  dark: {
    label: 'text-slate-200',
    input: 'bg-ink-950/60 text-white placeholder:text-slate-500',
    border: 'border-white/15 hover:border-white/30 focus:border-civic-400',
    borderError: 'border-red-400',
    error: 'text-red-300',
  },
}

/** A labelled input that shows its own error message and is announced properly by screen readers. */
export function Field({ label, error, variant = 'light', ...inputProps }: FieldProps) {
  const id = useId()
  const errorId = `${id}-error`
  const s = STYLES[variant]
  return (
    <div>
      <label htmlFor={id} className={`block text-sm font-medium ${s.label}`}>
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={`mt-1.5 block h-10 w-full rounded-lg border px-3.5 shadow-sm transition-colors ${s.input} ${
          error ? s.borderError : s.border
        }`}
        {...inputProps}
      />
      {error && (
        <p id={errorId} className={`mt-1.5 text-sm ${s.error}`}>
          {error}
        </p>
      )}
    </div>
  )
}
