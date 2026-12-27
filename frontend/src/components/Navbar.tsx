import { Eye, LogOut } from 'lucide-react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-2 py-1.5 text-sm font-medium transition-colors ${
    isActive ? 'text-white' : 'text-slate-300 hover:text-white'
  }`

export function Navbar() {
  const { user, loading, logout } = useAuth()
  const navigate = useNavigate()

  async function handleLogout() {
    await logout()
    navigate('/')
  }

  return (
    // The navy is also set as an inline style so the bar can never render white, whatever happens to the CSS tokens.
    <header
      className="sticky top-0 z-30 border-b border-white/10 bg-[#07121f] text-white"
      style={{ backgroundColor: '#07121f', color: '#ffffff' }}
    >
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6" aria-label="Main">
        <Link to="/" className="flex items-center gap-2.5 rounded-md">
          <span className="grid size-8 place-items-center rounded-lg bg-leaf-400 text-ink-950">
            <Eye aria-hidden="true" size={19} strokeWidth={2.4} />
          </span>
          <span className="font-display text-xl font-bold">CivicEye</span>
        </Link>

        <div className="flex items-center gap-1.5 sm:gap-3">
          {loading ? null : user ? (
            <>
              <NavLink to="/account" className={(s) => `${linkClass(s)} flex items-center gap-2`}>
                <span
                  aria-hidden="true"
                  className="grid size-7 place-items-center rounded-full bg-civic-500 text-xs font-bold text-white"
                >
                  {user.display_name.charAt(0).toUpperCase()}
                </span>
                <span className="max-w-28 truncate sm:max-w-48">{user.display_name}</span>
              </NavLink>
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-1.5 rounded-lg border border-white/20 px-3 py-1.5 text-sm font-medium text-slate-100 transition-colors hover:border-white/40 hover:bg-white/10"
              >
                <LogOut aria-hidden="true" size={15} />
                Log out
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={linkClass}>
                Log in
              </NavLink>
              <Link
                to="/register"
                className="rounded-lg bg-leaf-400 px-3.5 py-1.5 text-sm font-semibold text-ink-950 transition-colors hover:bg-leaf-300"
              >
                Register
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  )
}
