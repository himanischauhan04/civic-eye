import { Eye, LogOut, Menu, X } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useI18n } from '../i18n/context'
import { hasRole } from '../types'
import { LanguageSwitcher } from './LanguageSwitcher'
import { ThemeToggle } from './ThemeToggle'

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
    isActive ? 'bg-leaf-400/15 text-leaf-300' : 'text-slate-300 hover:text-leaf-300'
  }`

export function Navbar() {
  const { user, loading, logout } = useAuth()
  const { t } = useI18n()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  async function handleLogout() {
    await logout()
    navigate('/')
  }

  return (
    // The navy is also set as an inline style so the bar can never render white, whatever happens to the CSS tokens.
    <header
      className="scale-light sticky top-0 z-30 border-b border-white/10 bg-[#07121f] text-white"
      style={{ backgroundColor: '#07121f', color: '#ffffff' }}
    >
      <nav className="mx-auto flex h-12 max-w-6xl items-center gap-2 px-4 sm:px-6" aria-label={t('nav.main')}>
        <Link to="/" className="flex shrink-0 items-center gap-2 rounded-md">
          <span className="grid size-7 place-items-center rounded-lg bg-leaf-400 text-ink-950">
            <Eye aria-hidden="true" size={16} strokeWidth={2.4} />
          </span>
          <span className="font-display text-lg font-bold">CivicEye</span>
        </Link>

        {/*
          One set of links for every screen size. Below `md` it is a dropdown opened by the menu button; from `md` up
          it sits in the bar. Clicking anything inside closes the dropdown.
        */}
        <div
          onClick={() => setOpen(false)}
          className={`${
            open ? 'flex' : 'hidden'
          } absolute inset-x-0 top-12 flex-col gap-1 border-b border-white/10 bg-[#07121f] p-3 md:static md:flex md:flex-1 md:flex-row md:items-center md:gap-1 md:border-0 md:bg-transparent md:p-0 md:pl-3`}
        >
          <NavLink to="/reports" end className={linkClass}>
            {t('nav.reports')}
          </NavLink>
          <NavLink to="/map" className={linkClass}>
            {t('nav.map')}
          </NavLink>
          {user && (
            <NavLink to="/my-reports" className={linkClass}>
              {t('nav.myReports')}
            </NavLink>
          )}
          {hasRole(user, 'moderator') && (
            <NavLink to="/moderation" className={linkClass}>
              {t('nav.moderation')}
            </NavLink>
          )}
          {hasRole(user, 'admin') && (
            <NavLink to="/admin" className={linkClass}>
              {t('nav.admin')}
            </NavLink>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 md:mt-0 md:ml-auto md:border-0 md:pt-0">
            <Link
              to="/reports/new"
              className="rounded-lg bg-civic-600 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-civic-700"
            >
              {t('nav.report')}
            </Link>
            {loading ? null : user ? (
              <>
                <NavLink to="/account" className={(s) => `${linkClass(s)} flex items-center gap-2`}>
                  <span
                    aria-hidden="true"
                    className="grid size-6 place-items-center rounded-full bg-civic-500 text-xs font-bold text-white"
                  >
                    {user.display_name.charAt(0).toUpperCase()}
                  </span>
                  <span className="max-w-32 truncate">{user.display_name}</span>
                </NavLink>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center gap-1.5 rounded-lg border border-white/20 px-2.5 py-1.5 text-sm font-medium text-slate-100 transition-colors hover:border-white/40 hover:bg-white/10"
                >
                  <LogOut aria-hidden="true" size={14} />
                  {t('nav.logout')}
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login" className={linkClass}>
                  {t('nav.login')}
                </NavLink>
                <Link
                  to="/register"
                  className="rounded-lg border border-white/25 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                >
                  {t('nav.register')}
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="ml-auto flex items-center gap-1.5 md:ml-0">
          <LanguageSwitcher />
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={open ? t('nav.menuClose') : t('nav.menuOpen')}
            className="grid size-8 place-items-center rounded-lg border border-white/15 text-slate-200 transition-colors hover:border-white/40 hover:bg-white/10 md:hidden"
          >
            {open ? <X aria-hidden="true" size={16} /> : <Menu aria-hidden="true" size={16} />}
          </button>
        </div>
      </nav>
    </header>
  )
}
