import { ChevronLeft, ChevronRight } from 'lucide-react'

interface PaginationProps {
  page: number
  count: number
  pageSize?: number
  onPageChange: (page: number) => void
}

export function Pagination({ page, count, pageSize = 20, onPageChange }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(count / pageSize))
  if (pages <= 1) return null
  const buttonClass =
    'flex items-center gap-1 rounded-lg border border-slate-300 bg-surface px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50'
  return (
    <nav aria-label="Pages" className="mt-8 flex items-center justify-center gap-4">
      <button type="button" className={buttonClass} disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
        <ChevronLeft aria-hidden="true" size={16} />
        Previous
      </button>
      <span className="text-sm text-slate-700">
        Page {page} of {pages}
      </span>
      <button type="button" className={buttonClass} disabled={page >= pages} onClick={() => onPageChange(page + 1)}>
        Next
        <ChevronRight aria-hidden="true" size={16} />
      </button>
    </nav>
  )
}
