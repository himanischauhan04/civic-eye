import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { I18nProvider } from '../i18n/I18nProvider'
import { useI18n } from '../i18n/context'
import { hi } from '../i18n/hi'
import { resetApiState } from '../lib/api'
import { mockFetch } from '../test/helpers'

let systemDark = false
const listeners = new Set<() => void>()

beforeEach(() => {
  resetApiState()
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.lang = 'en'
  systemDark = false
  listeners.clear()
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return systemDark
    },
    media: query,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  }))
})
afterEach(() => vi.unstubAllGlobals())

function open(path = '/login') {
  mockFetch([{ status: 401 }])
  window.history.pushState({}, '', path)
  return render(<App />)
}

describe('Dark theme', () => {
  it('follows the device setting until the visitor chooses', async () => {
    systemDark = true
    open()
    await screen.findByRole('button', { name: 'Switch to light theme' })
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('is light by default and the toggle switches, labels itself and remembers the choice', async () => {
    const user = userEvent.setup()
    open()
    await user.click(await screen.findByRole('button', { name: 'Switch to dark theme' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem('civiceye-theme')).toBe('dark')
    await user.click(screen.getByRole('button', { name: 'Switch to light theme' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem('civiceye-theme')).toBe('light')
  })

  it('a saved choice beats the device setting', async () => {
    systemDark = true
    localStorage.setItem('civiceye-theme', 'light')
    open()
    await screen.findByRole('button', { name: 'Switch to dark theme' })
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('follows a change of the device setting while no choice is saved', async () => {
    open()
    await screen.findByRole('button', { name: 'Switch to dark theme' })
    systemDark = true
    act(() => listeners.forEach((fn) => fn()))
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('ignores garbage in localStorage', async () => {
    localStorage.setItem('civiceye-theme', 'purple')
    open()
    await screen.findByRole('button', { name: 'Switch to dark theme' })
    expect(document.documentElement.dataset.theme).toBe('light')
  })
})

describe('Language switcher', () => {
  it('switches the navbar to Hindi, sets the page language and remembers it', async () => {
    const user = userEvent.setup()
    open()
    const select = await screen.findByRole('combobox', { name: 'Language' })
    expect(select).toHaveValue('en')
    await user.selectOptions(select, 'hi')

    const nav = screen.getByRole('navigation', { name: 'मुख्य' })
    expect(within(nav).getByRole('link', { name: 'रिपोर्ट' })).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'नक्शा' })).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'लॉग इन' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('hi')
    expect(localStorage.getItem('civiceye-lang')).toBe('hi')
    expect(screen.getByRole('button', { name: 'डार्क थीम चालू करें' })).toBeInTheDocument()
  })

  it('starts in the saved language and can switch back', async () => {
    localStorage.setItem('civiceye-lang', 'hi')
    const user = userEvent.setup()
    open()
    const select = await screen.findByRole('combobox', { name: 'भाषा' })
    expect(select).toHaveValue('hi')
    await user.selectOptions(select, 'en')
    expect(
      within(await screen.findByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Reports' }),
    ).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
  })

  it('ignores an unknown saved language', async () => {
    localStorage.setItem('civiceye-lang', 'xx')
    open()
    expect(await screen.findByRole('combobox', { name: 'Language' })).toHaveValue('en')
  })

  it('fills in {values}', async () => {
    open()
    expect(await screen.findByText(`© ${new Date().getFullYear()} CivicEye`)).toBeInTheDocument()
  })

  it('falls back to English for a word a language does not have yet', () => {
    localStorage.setItem('civiceye-lang', 'hi')
    const table = hi as unknown as Record<string, string>
    const saved = table['nav.map']
    delete table['nav.map']
    try {
      function Probe() {
        const { t } = useI18n()
        return <p>{t('nav.map')}</p>
      }
      render(
        <I18nProvider>
          <Probe />
        </I18nProvider>,
      )
      expect(screen.getByText('Map')).toBeInTheDocument() // English, not the raw key and not blank
    } finally {
      table['nav.map'] = saved
    }
  })

  it('formats dates and numbers for the chosen language', () => {
    localStorage.setItem('civiceye-lang', 'hi')
    function Probe() {
      const { formatDate, formatNumber } = useI18n()
      return (
        <p>
          {formatDate('2027-03-05T10:00:00Z')}|{formatNumber(1234567)}
        </p>
      )
    }
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    )
    expect(screen.getByText(/मार्च/)).toBeInTheDocument()
    expect(screen.getByText(/12,34,567/)).toBeInTheDocument() // Indian digit grouping
  })

  it('has every English key in Hindi (nothing left blank)', async () => {
    const { en } = await import('../i18n/en')
    for (const key of Object.keys(en)) expect((hi as Record<string, string>)[key]).toBeTruthy()
  })
})

describe('Navbar menu and footer', () => {
  it('opens and closes the phone menu with the button and closes it after a click inside', async () => {
    const user = userEvent.setup()
    open('/login')
    const button = await screen.findByRole('button', { name: 'Open menu' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    await user.click(button)
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true')
    await user.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Map' }))
    expect(await screen.findByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows the footer links on every page', async () => {
    open('/login')
    const footer = await screen.findByRole('navigation', { name: 'Explore' })
    expect(within(footer).getByRole('link', { name: 'Reports' })).toHaveAttribute('href', '/reports')
    expect(within(footer).getByRole('link', { name: 'Map' })).toHaveAttribute('href', '/map')
    expect(within(footer).getByRole('link', { name: 'Report a problem' })).toHaveAttribute('href', '/reports/new')
  })
})
