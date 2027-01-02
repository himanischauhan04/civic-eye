import { ImageOff, MapPin, MessageCircle, ThumbsUp } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n/context'
import type { ReportSummary } from '../types'
import { CategoryIcon } from './CategoryIcon'
import { StatusBadge } from './StatusBadge'

function voteTotal(report: ReportSummary) {
  const c = report.vote_counts
  return c.STILL_EXISTS + c.ALREADY_FIXED + c.INCORRECT
}

/**
 * A compact report card. On a phone it is a row (small photo on the left, text on the right) so many fit on one
 * screen; from `sm` up it is a small vertical card with a 16:9 photo.
 */
export function ReportCard({ report }: { report: ReportSummary }) {
  const { t, formatDate } = useI18n()
  const votes = voteTotal(report)
  return (
    <article className="group relative flex overflow-hidden rounded-lg border border-slate-200 bg-surface transition-colors focus-within:ring-2 focus-within:ring-civic-400 hover:border-slate-300 sm:flex-col">
      <div className="w-24 shrink-0 overflow-hidden bg-slate-100 sm:aspect-[16/9] sm:w-full">
        {report.thumbnail ? (
          <img src={report.thumbnail} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <div className="grid size-full min-h-20 place-items-center text-slate-400">
            <ImageOff aria-hidden="true" size={24} />
            <span className="sr-only">{t('list.noPhoto')}</span>
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1 text-xs text-slate-600">
            <CategoryIcon name={report.category.icon} size={14} className="shrink-0 text-civic-600" />
            <span className="truncate">{report.category.name}</span>
          </span>
          <StatusBadge status={report.status} />
        </div>
        <h3 className="mt-1.5 line-clamp-2 text-sm font-semibold leading-snug text-slate-900">
          {/* The whole card is clickable: this link's ::after stretches over the card. */}
          <Link to={`/reports/${report.id}`} className="outline-none after:absolute after:inset-0 after:content-['']">
            {report.title}
          </Link>
        </h3>
        <p className="mt-1 flex items-center gap-1 text-xs text-slate-600">
          <MapPin aria-hidden="true" size={12} className="shrink-0" />
          <span className="truncate">
            {report.address || `${report.latitude.toFixed(4)}, ${report.longitude.toFixed(4)}`}
          </span>
        </p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
          {(votes > 0 || report.comments_count > 0) && (
            <>
              <span className="flex items-center gap-1">
                <ThumbsUp aria-hidden="true" size={12} />
                {t(votes === 1 ? 'card.vote' : 'card.votes', { n: votes })}
              </span>
              <span className="flex items-center gap-1">
                <MessageCircle aria-hidden="true" size={12} />
                {t(report.comments_count === 1 ? 'card.comment' : 'card.comments', { n: report.comments_count })}
              </span>
            </>
          )}
          <span>
            {report.reporter.display_name} · {formatDate(report.created_at)}
          </span>
        </p>
      </div>
    </article>
  )
}
