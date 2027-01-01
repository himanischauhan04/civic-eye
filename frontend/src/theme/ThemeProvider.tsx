import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ThemeContext, applyTheme, readStoredTheme, systemTheme, THEME_KEY, type Theme } from './context'

/**
 * Light or dark. Until the visitor clicks the toggle we follow the device setting; after that their choice is saved
 * in localStorage and wins. (index.html applies the same rule before the first paint, so nothing flashes.)
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<Theme | null>(readStoredTheme)
  const [system, setSystem] = useState<Theme>(systemTheme)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystem(query.matches ? 'dark' : 'light')
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  const theme = stored ?? system
  useEffect(() => applyTheme(theme), [theme])

  const toggle = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    setStored(next)
    try {
      localStorage.setItem(THEME_KEY, next)
    } catch {
      // private mode etc.: the choice still works until the tab closes
    }
  }, [theme])

  const value = useMemo(() => ({ theme, toggle }), [theme, toggle])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
