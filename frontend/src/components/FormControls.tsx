import { useId, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

const BASE = 'mt-1.5 block w-full rounded-lg border bg-surface px-3.5 text-slate-900 shadow-sm focus:outline-brand-600'

function Wrapper({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string
  label: string
  error?: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string
  error?: string
}

export function SelectField({ label, error, children, ...props }: SelectFieldProps) {
  const id = useId()
  return (
    <Wrapper id={id} label={label} error={error}>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`${BASE} h-10 ${error ? 'border-red-500' : 'border-slate-300'}`}
        {...props}
      >
        {children}
      </select>
    </Wrapper>
  )
}

interface TextAreaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string
  error?: string
  hint?: string
}

export function TextAreaField({ label, error, hint, ...props }: TextAreaFieldProps) {
  const id = useId()
  return (
    <Wrapper id={id} label={label} error={error} hint={hint}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`${BASE} min-h-32 py-2.5 ${error ? 'border-red-500' : 'border-slate-300'}`}
        {...props}
      />
    </Wrapper>
  )
}

export const primaryButton =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-civic-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-civic-700 disabled:cursor-not-allowed disabled:opacity-60'

export const secondaryButton =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-surface px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60'
