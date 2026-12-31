import { useState } from 'react'
import { describeError } from '../lib/api'
import { useCountdown } from '../lib/useCountdown'

export const RESEND_SECONDS = 60

/** "Send a new code" with a countdown, so nobody can click it faster than the server allows. */
export function ResendCode({ send, startWaiting = false }: { send: () => Promise<string>; startWaiting?: boolean }) {
  const [wait, setWait] = useCountdown(startWaiting ? RESEND_SECONDS : 0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function handleClick() {
    setBusy(true)
    setMessage('')
    setError('')
    try {
      setMessage(await send())
      setWait(RESEND_SECONDS)
    } catch (e) {
      setError(describeError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="text-sm text-slate-300">
      <button
        type="button"
        onClick={handleClick}
        disabled={busy || wait > 0}
        className="font-medium text-civic-300 underline underline-offset-4 hover:text-white disabled:cursor-not-allowed disabled:text-slate-500 disabled:no-underline"
      >
        {wait > 0 ? `Send a new code in ${wait} s` : 'Send a new code'}
      </button>
      {message && (
        <p role="status" className="mt-2 text-leaf-300">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-red-300">
          {error}
        </p>
      )}
    </div>
  )
}
