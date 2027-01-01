import { Moon, Sun } from 'lucide-react'
import { useI18n } from '../i18n/context'
import { useTheme } from '../theme/context'

export function ThemeToggle() {
  const { theme, toggle } = useTheme()
  const { t } = useI18n()
  const Icon = theme === 'dark' ? Sun : Moon
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === 'dark' ? t('theme.toLight') : t('theme.toDark')}
      title={theme === 'dark' ? t('theme.toLight') : t('theme.toDark')}
      className="grid size-8 place-items-center rounded-lg border border-white/15 text-slate-200 transition-colors hover:border-white/40 hover:bg-white/10"
    >
      <Icon aria-hidden="true" size={16} />
    </button>
  )
}
