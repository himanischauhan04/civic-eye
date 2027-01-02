import { CircleCheck, Clock, FileText, Percent } from 'lucide-react'
import { CountUp } from './CountUp'
import { useI18n } from '../i18n/context'
import type { PublicStats } from '../types'

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)

/** Four stat cards: a big tabular number, a label, and a small muted sub-label. Dashes while loading or on error. */
export function KpiCards({ stats }: { stats: PublicStats | null }) {
  const { t, formatNumber } = useI18n()
  const pct = (n: number) => String(formatNumber(percent(n, stats?.filed ?? 0)))
  const cards = [
    {
      label: t('home.kpi.filed'),
      Icon: FileText,
      value: stats && <CountUp value={stats.filed} format={formatNumber} />,
      sub: t('home.kpi.filedSub'),
    },
    {
      label: t('home.kpi.pending'),
      Icon: Clock,
      value: stats && <CountUp value={stats.pending} format={formatNumber} />,
      sub: stats ? t('home.kpi.pendingSub', { pct: pct(stats.pending) }) : '',
    },
    {
      label: t('home.kpi.solved'),
      Icon: CircleCheck,
      value: stats && <CountUp value={stats.resolved} format={formatNumber} />,
      sub: stats ? t('home.kpi.solvedSub', { pct: pct(stats.resolved) }) : '',
    },
    {
      label: t('home.kpi.rate'),
      Icon: Percent,
      value: stats && <CountUp value={percent(stats.resolved, stats.filed)} format={(n) => `${formatNumber(n)}%`} />,
      sub: t('home.kpi.rateSub'),
    },
  ]
  return (
    <dl aria-label={t('home.statsLabel')} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map(({ label, value, sub, Icon }) => (
        <div key={label} className="lift rounded-lg border border-slate-200 bg-surface p-4">
          <dt className="flex items-center gap-2 text-sm font-medium text-slate-600">
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-civic-500/10 text-civic-600">
              <Icon aria-hidden="true" size={15} />
            </span>
            {label}
          </dt>
          <dd className="mt-2">
            <span className="kpi-number block">{value ?? '–'}</span>
            <span className="meta-text mt-1.5 block min-h-[1.1em]">{sub}</span>
          </dd>
        </div>
      ))}
    </dl>
  )
}
