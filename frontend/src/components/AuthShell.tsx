import type { ReactNode } from 'react'
import { Backdrop } from './Backdrop'

/** The centred frosted-glass card used by the Login and Register pages. */
export function AuthShell({
  title,
  subtitle,
  footer,
  children,
}: {
  title: string
  subtitle: string
  footer: ReactNode
  children: ReactNode
}) {
  return (
    <Backdrop className="flex flex-1 flex-col">
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-ink-900/65 p-6 shadow-2xl shadow-black/50 backdrop-blur-xl sm:p-8">
          <h1 className="font-display text-3xl font-bold">{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">{subtitle}</p>
          <div className="mt-6">{children}</div>
          <p className="mt-6 border-t border-white/10 pt-5 text-sm text-slate-300">{footer}</p>
        </div>
      </div>
    </Backdrop>
  )
}
