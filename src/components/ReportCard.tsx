import { ImageOff, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatDate } from '../lib/format'
import type { ReportSummary } from '../types'
import { CategoryIcon } from './CategoryIcon'
import { StatusBadge } from './StatusBadge'

export function ReportCard({ report }: { report: ReportSummary }) {
  return (
    <article className="group relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-shadow focus-within:ring-2 focus-within:ring-civic-400 hover:shadow-md">
      <div className="aspect-[4/3] overflow-hidden bg-slate-100">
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
        <p className="mt-3 text-xs text-slate-500">
          {report.reporter.display_name} · {formatDate(report.created_at)}
        </p>
      </div>
    </article>
  )
}
