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
      value: stats && formatNumber(stats.filed),
      sub: t('home.kpi.filedSub'),
    },
    {
      label: t('home.kpi.pending'),
      value: stats && formatNumber(stats.pending),
      sub: stats ? t('home.kpi.pendingSub', { pct: pct(stats.pending) }) : '',
    },
    {
      label: t('home.kpi.solved'),
      value: stats && formatNumber(stats.resolved),
      sub: stats ? t('home.kpi.solvedSub', { pct: pct(stats.resolved) }) : '',
    },
    {
      label: t('home.kpi.rate'),
      value: stats && `${pct(stats.resolved)}%`,
      sub: t('home.kpi.rateSub'),
    },
  ]
  return (
    <dl aria-label={t('home.statsLabel')} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map(({ label, value, sub }) => (
        <div key={label} className="rounded-lg border border-slate-200 bg-surface p-4">
          <dt className="text-sm font-medium text-slate-600">{label}</dt>
          <dd className="mt-2">
            <span className="kpi-number block">{value ?? '–'}</span>
            <span className="meta-text mt-1.5 block min-h-[1.1em]">{sub}</span>
          </dd>
        </div>
      ))}
    </dl>
  )
}
