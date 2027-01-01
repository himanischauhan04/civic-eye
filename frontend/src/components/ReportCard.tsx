import { ImageOff, MapPin, MessageCircle, ThumbsUp } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatDate } from '../lib/format'
import type { ReportSummary } from '../types'
import { CategoryIcon } from './CategoryIcon'
import { StatusBadge } from './StatusBadge'

function voteTotal(report: ReportSummary) {
  const c = report.vote_counts
  return c.STILL_EXISTS + c.ALREADY_FIXED + c.INCORRECT
}

export function ReportCard({ report }: { report: ReportSummary }) {
  return (
    <article className="group relative overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-sm transition-shadow focus-within:ring-2 focus-within:ring-civic-400 hover:shadow-md">
      <div className="aspect-[16/9] overflow-hidden bg-slate-100">
        {report.thumbnail ? (
          <img
            src={report.thumbnail}
            alt=""
            loading="lazy"
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="grid size-full place-items-center text-slate-400">
            <ImageOff aria-hidden="true" size={32} />
          </div>
        )}
      </div>
      <div className="p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-sm text-slate-600">
            <CategoryIcon name={report.category.icon} className="text-civic-600" />
            {report.category.name}
          </span>
          <StatusBadge status={report.status} />
        </div>
        <h3 className="mt-2 line-clamp-2 font-display text-lg font-bold leading-snug text-slate-900">
          {/* The whole card is clickable: this link's ::after stretches over the card. */}
          <Link to={`/reports/${report.id}`} className="outline-none after:absolute after:inset-0 after:content-['']">
            {report.title}
          </Link>
        </h3>
        <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-600">
          <MapPin aria-hidden="true" size={14} className="shrink-0" />
          <span className="truncate">
            {report.address || `${report.latitude.toFixed(4)}, ${report.longitude.toFixed(4)}`}
          </span>
        </p>
        {(voteTotal(report) > 0 || report.comments_count > 0) && (
          <p className="mt-2 flex items-center gap-4 text-sm text-slate-600">
            <span className="flex items-center gap-1.5">
              <ThumbsUp aria-hidden="true" size={14} />
              {voteTotal(report)} {voteTotal(report) === 1 ? 'vote' : 'votes'}
            </span>
            <span className="flex items-center gap-1.5">
              <MessageCircle aria-hidden="true" size={14} />
              {report.comments_count} {report.comments_count === 1 ? 'comment' : 'comments'}
            </span>
          </p>
        )}
        <p className="mt-3 text-xs text-slate-500">
          {report.reporter.display_name} · {formatDate(report.created_at)}
        </p>
      </div>
    </article>
  )
}
