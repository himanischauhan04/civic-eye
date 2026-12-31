import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { resetApiState } from '../lib/api'
import { mockFetch, USER } from '../test/helpers'

beforeEach(() => {
  resetApiState()
  document.cookie = 'csrftoken=test-csrf; path=/'
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const START = { status: 401 } // the "am I logged in?" check at startup
const BAD_CODE = { detail: 'That code is wrong or has expired. Ask for a new one.' }

function open(path: string) {
  window.history.pushState({}, '', path)
  render(<App />)
}

async function fillRegister(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Email'), 'new@example.com')
  await user.type(screen.getByLabelText('Display name'), 'New User')
  await user.type(screen.getByLabelText('Password'), 'Str0ng-pass-123')
  await user.type(screen.getByLabelText('Confirm password'), 'Str0ng-pass-123')
  await user.click(screen.getByRole('button', { name: 'Register' }))
}

describe('Sign-up with an email code', () => {
  it('moves to the code screen after registering, without logging in', async () => {
    const calls = mockFetch([START, { status: 201, body: { email: 'new@example.com', detail: 'We sent a code.' } }])
    open('/register')
    await fillRegister(userEvent.setup())

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument()
    expect(screen.getByText(/We sent a 6-digit code to new@example.com/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
    const register = calls.find((c) => c.url === '/api/auth/register/')!
    expect(JSON.parse(register.init!.body as string)).toEqual({
      email: 'new@example.com',
      display_name: 'New User',
      password: 'Str0ng-pass-123',
    })
  })

  it('logs in once the right code is entered', async () => {
    const calls = mockFetch([
      START,
      { status: 201, body: { email: 'new@example.com', detail: 'ok' } },
      { status: 200, body: { access: 'tok', user: USER } },
    ])
    open('/register')
    const user = userEvent.setup()
    await fillRegister(user)
    await user.type(await screen.findByLabelText('6-digit code'), '123456')
    await user.click(screen.getByRole('button', { name: 'Verify and continue' }))

    expect(await screen.findByRole('button', { name: 'Log out' })).toBeInTheDocument()
    const verify = calls.find((c) => c.url === '/api/auth/verify-email/')!
    expect(JSON.parse(verify.init!.body as string)).toEqual({ email: 'new@example.com', code: '123456' })
  })

  it('only accepts digits, at most 6', async () => {
    mockFetch([START])
    open('/verify-email')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('6-digit code'), '12ab-34 5678')
    expect(screen.getByLabelText('6-digit code')).toHaveValue('123456')
  })

  it('does not call the server for a short code', async () => {
    const calls = mockFetch([START])
    open('/verify-email')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), 'new@example.com')
    await user.type(screen.getByLabelText('6-digit code'), '123')
    await user.click(screen.getByRole('button', { name: 'Verify and continue' }))
    expect(await screen.findByText('Enter the 6-digit code.')).toBeInTheDocument()
    expect(calls.some((c) => c.url === '/api/auth/verify-email/')).toBe(false)
  })

  it('shows the server message for a wrong code and stays on the screen', async () => {
    mockFetch([START, { status: 400, body: BAD_CODE }])
    open('/verify-email')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), 'new@example.com')
    await user.type(screen.getByLabelText('6-digit code'), '000000')
    await user.click(screen.getByRole('button', { name: 'Verify and continue' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That code is wrong or has expired. Ask for a new one.')
    expect(screen.queryByText('Please fix the highlighted fields.')).not.toBeInTheDocument()
  })

  it('sends someone who logs in with an unverified account to the code screen, with a notice', async () => {
    mockFetch([
      START,
      {
        status: 403,
        body: {
          detail: 'Verify your email address before logging in.',
          code: 'email_not_verified',
          email: 'new@example.com',
        },
      },
    ])
    open('/login')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), 'new@example.com')
    await user.type(screen.getByLabelText('Password'), 'Str0ng-pass-123')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Your email is not verified yet')
    // the address came with us, so the email box is not asked for again
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument()
    // and a new code can be requested straight away
    expect(screen.getByRole('button', { name: 'Send a new code' })).toBeEnabled()
  })
})

describe('Asking for a new code', () => {
  it('makes you wait 60 seconds after sign-up, then sends and starts the wait again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const calls = mockFetch([
      START,
      { status: 201, body: { email: 'new@example.com', detail: 'ok' } },
      { status: 200, body: { detail: 'If that address is waiting for verification, we sent a new code.' } },
    ])
    open('/register')
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await fillRegister(user)

    const button = await screen.findByRole('button', { name: 'Send a new code in 60 s' })
    expect(button).toBeDisabled()
    for (let i = 0; i < 60; i++) await act(async () => void vi.advanceTimersByTime(1000))
    await user.click(await screen.findByRole('button', { name: 'Send a new code' }))

    expect(await screen.findByRole('status')).toHaveTextContent('we sent a new code')
    expect(await screen.findByRole('button', { name: /Send a new code in \d+ s/ })).toBeDisabled()
    const resend = calls.find((c) => c.url === '/api/auth/resend-code/')!
    expect(JSON.parse(resend.init!.body as string)).toEqual({ email: 'new@example.com' })
  })

  it('shows the server wait message if it says to wait', async () => {
    mockFetch([
      START,
      { status: 429, body: { detail: 'Please wait 30 seconds before asking for another code.', retry_after: 30 } },
    ])
    open('/verify-email')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), 'new@example.com')
    await user.click(screen.getByRole('button', { name: 'Send a new code' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Please wait 30 seconds before asking for another code.')
  })
})

describe('Forgot password', () => {
  it('has a link from the login page', async () => {
    mockFetch([START])
    open('/login')
    expect(await screen.findByRole('link', { name: 'Forgot password?' })).toHaveAttribute('href', '/forgot-password')
  })

  it('asks for the email, then the code and a new password, then sends you to log in', async () => {
    const calls = mockFetch([
      START,
      { status: 200, body: { detail: 'If that email has an account, we sent a 6-digit code.' } },
      { status: 200, body: { detail: 'Your password was changed. Log in with the new password.' } },
    ])
    open('/forgot-password')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.click(screen.getByRole('button', { name: 'Send me a code' }))

    expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('6-digit code'), '654321')
    await user.type(screen.getByLabelText('New password'), 'N3w-strong-pass-9')
    await user.type(screen.getByLabelText('Confirm new password'), 'N3w-strong-pass-9')
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Your password was changed')
    const reset = calls.find((c) => c.url === '/api/auth/reset-password/')!
    expect(JSON.parse(reset.init!.body as string)).toEqual({
      email: 'asha@example.com',
      code: '654321',
      new_password: 'N3w-strong-pass-9',
    })
  })

  it('catches mismatched passwords before asking the server', async () => {
    const calls = mockFetch([START])
    open('/reset-password')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('6-digit code'), '654321')
    await user.type(screen.getByLabelText('New password'), 'N3w-strong-pass-9')
    await user.type(screen.getByLabelText('Confirm new password'), 'different-pass-1')
    await user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText('Passwords do not match.')).toBeInTheDocument()
    expect(calls.some((c) => c.url === '/api/auth/reset-password/')).toBe(false)
  })

  it('shows the weak-password message under the password field', async () => {
    mockFetch([START, { status: 400, body: { new_password: ['This password is too common.'] } }])
    open('/reset-password')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('6-digit code'), '654321')
    await user.type(screen.getByLabelText('New password'), 'password123')
    await user.type(screen.getByLabelText('Confirm new password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText('This password is too common.')).toBeInTheDocument()
  })

  it('shows the generic wrong-code message when the reset code is bad', async () => {
    mockFetch([START, { status: 400, body: BAD_CODE }])
    open('/reset-password')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('6-digit code'), '000000')
    await user.type(screen.getByLabelText('New password'), 'N3w-strong-pass-9')
    await user.type(screen.getByLabelText('Confirm new password'), 'N3w-strong-pass-9')
    await user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('wrong or has expired')
  })
})
