import type { ReactNode } from 'react'

/**
 * One block of a page. Every section after the first is separated by a thin line and the same generous space, so the
 * page reads as clear steps. `action` is a link on the right of the heading ("View all").
 */
export function Section({
  id,
  title,
  lead,
  action,
  first = false,
  children,
}: {
  id: string
  title: string
  lead?: string
  action?: ReactNode
  first?: boolean
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className={first ? 'mt-6' : 'mt-10 border-t border-slate-200 pt-8'}>
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id={id} className="section-title">
            {title}
          </h2>
          {lead && <p className="mt-1 text-sm text-slate-600">{lead}</p>}
        </div>
        {action && <div className="shrink-0 text-sm font-medium">{action}</div>}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  )
}
