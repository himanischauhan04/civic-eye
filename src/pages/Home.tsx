import {
  Camera,
  CircleCheck,
  Construction,
  Droplets,
  Lightbulb,
  Trash2,
  Users,
  Waves,
  type LucideIcon,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { Backdrop } from '../components/Backdrop'

const CATEGORIES: { label: string; Icon: LucideIcon }[] = [
  { label: 'Potholes', Icon: Construction },
  { label: 'Streetlights', Icon: Lightbulb },
  { label: 'Garbage', Icon: Trash2 },
  { label: 'Water leaks', Icon: Droplets },
  { label: 'Drainage', Icon: Waves },
]

const STEPS: { title: string; text: string; Icon: LucideIcon }[] = [
  { title: 'Report it', text: 'Add a photo and a pin. It goes on the public map.', Icon: Camera },
  { title: 'Neighbours confirm it', text: 'Residents say whether it is still there or already fixed.', Icon: Users },
  {
    title: 'Follow it to resolved',
    text: 'Moderators update the status, and the history stays visible.',
    Icon: CircleCheck,
  },
]

export function Home() {
  const { user } = useAuth()
  return (
    // One screen on desktop: navbar (4rem) + this block = 100% of the window height.
    <Backdrop className="flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-12 sm:px-6">
        <h1 className="max-w-2xl font-display text-4xl font-bold leading-tight tracking-[-0.01em] text-white sm:text-5xl">
          See a problem on your street? Put it on the map.
        </h1>
        <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-200">
          Report potholes, broken streetlights and overflowing bins with a photo and a pin. Neighbours confirm them,
          moderators track them, and everyone can see when they are fixed.
        </p>

        {user ? (
          <div className="mt-7 max-w-xl rounded-xl border border-white/15 bg-white/10 p-4 text-slate-100 backdrop-blur">
            <p>
              Welcome back, <strong className="text-white">{user.display_name}</strong>.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <Link
                to="/reports/new"
                className="rounded-lg bg-leaf-400 px-4 py-2 text-sm font-semibold text-ink-950 transition-colors hover:bg-leaf-300"
              >
                Report a problem
              </Link>
              <Link
                to="/reports"
                className="rounded-lg border border-white/30 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/15"
              >
                Browse reports
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link
              to="/register"
              className="rounded-lg bg-leaf-400 px-5 py-2.5 text-center font-semibold text-ink-950 shadow-lg shadow-leaf-400/20 transition-colors hover:bg-leaf-300"
            >
              Create an account
            </Link>
            <Link
              to="/login"
              className="rounded-lg border border-white/30 bg-white/5 px-5 py-2.5 text-center font-semibold text-white backdrop-blur transition-colors hover:bg-white/15"
            >
              Log in
            </Link>
          </div>
        )}

        <ul className="mt-8 flex flex-wrap gap-2" aria-label="Things you can report">
          {CATEGORIES.map(({ label, Icon }) => (
            <li
              key={label}
              className="flex items-center gap-1.5 rounded-full border border-white/15 bg-ink-900/70 px-3 py-1 text-sm text-slate-200"
            >
              <Icon aria-hidden="true" size={14} className="text-leaf-400" />
              {label}
            </li>
          ))}
        </ul>
      </div>

      <section className="border-t border-white/10 bg-[#07121f]/80 backdrop-blur-sm" aria-labelledby="how-heading">
        <h2 id="how-heading" className="sr-only">
          How a report gets fixed
        </h2>
        <ol className="mx-auto grid max-w-6xl gap-5 px-4 py-6 sm:px-6 md:grid-cols-3 md:gap-8">
          {STEPS.map(({ title, text, Icon }) => (
            <li key={title} className="flex items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-civic-500/20 text-civic-300">
                <Icon aria-hidden="true" size={18} />
              </span>
              <div>
                <h3 className="font-display text-base font-bold text-white">{title}</h3>
                <p className="mt-0.5 text-sm leading-snug text-slate-300">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <footer className="border-t border-white/10 bg-[#07121f]" style={{ backgroundColor: '#07121f' }}>
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-4 text-sm text-slate-400 sm:flex-row sm:justify-between sm:px-6">
          <span>© 2026 CivicEye</span>
          <span>Community-powered civic issue reporting</span>
        </div>
      </footer>
    </Backdrop>
  )
}
