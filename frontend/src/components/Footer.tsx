import { Link } from 'react-router-dom'
import { useI18n } from '../i18n/context'

const YEAR = new Date().getFullYear()

export function Footer() {
  const { t } = useI18n()
  return (
    <footer className="border-t border-slate-200 bg-surface">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <p className="font-display font-bold text-slate-900">CivicEye</p>
          <p>{t('footer.tagline')}</p>
        </div>
        <nav aria-label={t('footer.explore')} className="flex flex-wrap gap-x-4 gap-y-1">
          <Link to="/reports" className="hover:text-slate-900 hover:underline">
            {t('nav.reports')}
          </Link>
          <Link to="/map" className="hover:text-slate-900 hover:underline">
            {t('nav.map')}
          </Link>
          <Link to="/reports/new" className="hover:text-slate-900 hover:underline">
            {t('nav.report')}
          </Link>
          <Link to="/faq" className="hover:text-slate-900 hover:underline">
            {t('footer.faq')}
          </Link>
          <Link to="/contact" className="hover:text-slate-900 hover:underline">
            {t('footer.contact')}
          </Link>
        </nav>
        <p className="text-xs text-slate-500">{t('footer.copyright', { year: YEAR })}</p>
      </div>
    </footer>
  )
}
