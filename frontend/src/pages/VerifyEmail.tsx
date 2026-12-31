import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { AuthShell } from '../components/AuthShell'
import { CodeField } from '../components/CodeField'
import { Field } from '../components/Field'
import { FormError, SubmitButton } from '../components/FormParts'
import { ResendCode } from '../components/ResendCode'
import { authApi, describeError } from '../lib/api'

interface VerifyState {
  email?: string
  /** true right after sign-up (a code was just sent), so "send a new code" starts with a pause */
  justSent?: boolean
  notice?: string
}

export function VerifyEmail() {
  const { user, verifyEmail } = useAuth()
  const navigate = useNavigate()
  const state = (useLocation().state as VerifyState | null) ?? {}

  const [email, setEmail] = useState(state.email ?? '')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)

  if (user) return <Navigate to="/" replace />

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setFieldErrors({})
    if (code.length !== 6) {
      setFieldErrors({ code: 'Enter the 6-digit code.' })
      return
    }
    setSubmitting(true)
    try {
      await verifyEmail(email, code)
      navigate('/', { replace: true })
    } catch (e) {
      const { message, fields } = describeError(e)
      setError(message)
      setFieldErrors(fields)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      title="Check your email"
      subtitle={
        state.email
          ? `We sent a 6-digit code to ${state.email}. It works for 10 minutes.`
          : 'Enter your email and the 6-digit code we sent you. It works for 10 minutes.'
      }
      footer={
        <>
          Wrong address?{' '}
          <Link to="/register" className="font-medium text-civic-300 underline underline-offset-4 hover:text-white">
            Start again
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {state.notice && (
          <p role="status" className="rounded-lg border border-amber-300/30 bg-amber-400/10 p-3 text-sm text-amber-100">
            {state.notice}
          </p>
        )}
        {error && <FormError message={error} />}
        {!state.email && (
          <Field
            variant="dark"
            label="Email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
            required
          />
        )}
        <CodeField value={code} onChange={setCode} error={fieldErrors.code} />
        <SubmitButton submitting={submitting}>{submitting ? 'Checking...' : 'Verify and continue'}</SubmitButton>
      </form>
      <div className="mt-4">
        <ResendCode send={() => authApi.resendCode(email)} startWaiting={Boolean(state.justSent)} />
      </div>
    </AuthShell>
  )
}
