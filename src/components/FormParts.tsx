import { CircleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

/** Error banner for the dark glass cards. role="alert" makes screen readers announce it. */
export function FormError({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-red-400/30 bg-red-500/15 p-3 text-sm text-red-100"
    >
      <CircleAlert aria-hidden="true" size={17} className="mt-0.5 shrink-0 text-red-300" />
      {message}
    </p>
  )
}

export function SubmitButton({ submitting, children }: { submitting: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={submitting}
      className="h-11 w-full rounded-lg bg-leaf-400 px-4 font-semibold text-ink-950 shadow-lg shadow-leaf-400/20 transition-colors hover:bg-leaf-300 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {children}
    </button>
  )
}
