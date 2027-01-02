import { useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import type { ReportStatus } from '../types'

const STYLES: Record<ReportStatus, string> = {
  PENDING: 'bg-amber-100 text-amber-900',
  UNDER_REVIEW: 'bg-sky-100 text-sky-900',
  ACKNOWLEDGED: 'bg-indigo-100 text-indigo-900',
  IN_PROGRESS: 'bg-violet-100 text-violet-900',
  RESOLVED: 'bg-emerald-100 text-emerald-900',
  REJECTED: 'bg-slate-200 text-slate-800',
}

export function StatusBadge({ status }: { status: ReportStatus }) {
  const { t } = useI18n()
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs whitespace-nowrap font-semibold ${STYLES[status]}`}
    >
      {t(`status.${status}` as MessageKey)}
    </span>
  )
}
