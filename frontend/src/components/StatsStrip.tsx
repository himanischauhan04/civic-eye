import { useEffect, useState } from 'react'
import { useI18n } from '../i18n/context'
import { reportsApi } from '../lib/reports'
import type { PublicStats } from '../types'

/** Three live numbers from the public stats endpoint. While loading (or if it fails) they show a dash. */
export function StatsStrip() {
  const { t, formatNumber } = useI18n()
  const [stats, setStats] = useState<PublicStats | null>(null)

  useEffect(() => {
    let cancelled = false
    reportsApi
      .stats()
      .then((s) => !cancelled && setStats(s))
      .catch(() => undefined) // the strip is decoration: keep the dashes
    return () => {
      cancelled = true
    }
  }, [])

  const items = [
    { label: t('home.filed'), value: stats?.filed },
    { label: t('home.pending'), value: stats?.pending },
    { label: t('home.resolved'), value: stats?.resolved },
  ]
  return (
    <dl
      aria-label={t('home.statsLabel')}
      className="grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-surface"
    >
      {items.map(({ label, value }) => (
        <div key={label} className="px-3 py-3 text-center sm:px-5">
          <dd className="text-xl font-bold text-slate-900 sm:text-2xl">
            {value === undefined ? '–' : formatNumber(value)}
          </dd>
          <dt className="mt-0.5 text-xs text-slate-600 sm:text-sm">{label}</dt>
        </div>
      ))}
    </dl>
  )
}
