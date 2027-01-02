import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApiState } from '../lib/api'
import { mockFetch } from '../test/helpers'
import { renderApp } from '../test/renderApp'

beforeEach(() => {
  resetApiState()
  localStorage.clear()
  mockFetch((url) => {
    if (url === '/api/auth/refresh/') return { status: 401 }
    throw new Error(`Unexpected request ${url}`)
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('FAQ page', () => {
  it('lists the questions as buttons, with the first answer open', async () => {
    renderApp('/faq')
    expect(await screen.findByRole('heading', { name: 'Frequently asked questions', level: 1 })).toBeInTheDocument()
    const first = screen.getByRole('button', { name: 'How do I report a problem?' })
    expect(first).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByRole('button', { name: /\?$/ })).toHaveLength(9)
    expect(screen.getByRole('region', { name: 'How do I report a problem?' })).toBeVisible()
  })

  it('opens an answer on click and closes the previous one', async () => {
    renderApp('/faq')
    const user = userEvent.setup()
    const votes = await screen.findByRole('button', { name: 'What does voting do?' })
    expect(votes).toHaveAttribute('aria-expanded', 'false')
    await user.click(votes)
    expect(votes).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/never change the status by themselves/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'How do I report a problem?' })).toHaveAttribute('aria-expanded', 'false')
    await user.click(votes)
    expect(votes).toHaveAttribute('aria-expanded', 'false')
  })

  it('links to the contact page and is available in Hindi', async () => {
    localStorage.setItem('civiceye-lang', 'hi')
    renderApp('/faq')
    expect(await screen.findByRole('heading', { name: 'अक्सर पूछे जाने वाले प्रश्न', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'सहायता से संपर्क करें' })).toHaveAttribute('href', '/contact')
  })
})

describe('Sign-in pages in Hindi', () => {
  it('translates the login and register pages', async () => {
    localStorage.setItem('civiceye-lang', 'hi')
    renderApp('/login')
    expect(await screen.findByRole('heading', { name: 'लॉग इन', level: 1 })).toBeInTheDocument()
    expect(screen.getByLabelText('पासवर्ड')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'पासवर्ड भूल गए?' })).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('link', { name: 'खाता बनाएँ' }))
    expect(await screen.findByRole('heading', { name: 'अपना खाता बनाएँ', level: 1 })).toBeInTheDocument()
    expect(screen.getByLabelText('पासवर्ड दोबारा लिखें')).toBeInTheDocument()
  })
})
