import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApiState } from '../lib/api'
import { mockFetch, USER } from '../test/helpers'
import { renderApp } from '../test/renderApp'

beforeEach(() => {
  resetApiState()
  localStorage.clear()
  document.cookie = 'csrftoken=test-csrf; path=/'
})
afterEach(() => vi.unstubAllGlobals())

function backend(contact: { status: number; body?: unknown }, loggedIn = false) {
  return mockFetch((url) => {
    if (url === '/api/auth/refresh/') return loggedIn ? { status: 200, body: { access: 'tok' } } : { status: 401 }
    if (url === '/api/auth/me/') return { status: 200, body: USER }
    if (url === '/api/contact/') return contact
    throw new Error(`Unexpected request ${url}`)
  })
}

async function fill(user: ReturnType<typeof userEvent.setup>, message = 'The map does not load on my phone.') {
  await user.type(await screen.findByLabelText('Your name'), 'Ravi')
  await user.type(screen.getByLabelText('Email'), 'ravi@example.com')
  await user.type(screen.getByLabelText('Message'), message)
}

describe('Contact page', () => {
  it('sends the message and shows a confirmation', async () => {
    const calls = backend({ status: 201, body: { detail: 'ok' } })
    renderApp('/contact')
    const user = userEvent.setup()
    await user.selectOptions(await screen.findByLabelText('What is this about?'), 'bug')
    await fill(user)
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByText('Message sent')).toBeInTheDocument()
    expect(screen.getByText(/We will reply to ravi@example.com/)).toBeInTheDocument()
    const sent = calls.find((c) => c.url === '/api/contact/')!
    expect(JSON.parse(String(sent.init?.body))).toEqual({
      name: 'Ravi',
      email: 'ravi@example.com',
      topic: 'bug',
      message: 'The map does not load on my phone.',
      website: '',
    })
  })

  it('shows field errors from the server and keeps what was typed', async () => {
    backend({ status: 400, body: { message: ['Ensure this field has at least 10 characters.'] } })
    renderApp('/contact')
    const user = userEvent.setup()
    await fill(user, 'short')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByText('Ensure this field has at least 10 characters.')).toBeInTheDocument()
    expect(screen.getByLabelText('Message')).toHaveValue('short')
  })

  it('shows a calm message when the server cannot send (503)', async () => {
    backend({
      status: 503,
      body: { detail: 'Could not send your message right now. Please try again in a few minutes.' },
    })
    renderApp('/contact')
    const user = userEvent.setup()
    await fill(user)
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Please try again in a few minutes')
  })

  it('fills in the name and email of a logged-in user, and can pre-select a topic', async () => {
    backend({ status: 201 }, true)
    renderApp('/contact?topic=feedback')
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveValue('asha@example.com'))
    expect(screen.getByLabelText('Your name')).toHaveValue('Asha')
    expect(screen.getByLabelText('What is this about?')).toHaveValue('feedback')
  })

  it('has a hidden spam-trap field that people cannot reach', async () => {
    backend({ status: 201 })
    renderApp('/contact')
    await screen.findByLabelText('Your name')
    const trap = document.querySelector('input[autocomplete="off"][tabindex="-1"]')
    expect(trap).not.toBeNull()
    expect(trap!.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('counts the characters', async () => {
    backend({ status: 201 })
    renderApp('/contact')
    await userEvent.setup().type(await screen.findByLabelText('Message'), 'hello')
    expect(screen.getByText('5 / 2000')).toBeInTheDocument()
  })
})
