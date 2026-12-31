import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { AuthShell } from '../components/AuthShell'
import { CodeField } from '../components/CodeField'
import { Field } from '../components/Field'
import { FormError, SubmitButton } from '../components/FormParts'
import { ResendCode } from '../components/ResendCode'
import { authApi, describeError } from '../lib/api'

export function ResetPassword() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const state = (useLocation().state as { email?: string; justSent?: boolean } | null) ?? {}

  const [email, setEmail] = useState(state.email ?? '')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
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
    if (password !== confirm) {
      setFieldErrors({ confirm: 'Passwords do not match.' })
      return
    }
    setSubmitting(true)
    try {
      await authApi.resetPassword(email, code, password)
      navigate('/login', {
        replace: true,
        state: { notice: 'Your password was changed. Log in with the new password.' },
      })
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
      title="Choose a new password"
      subtitle={
        state.email
          ? `If ${state.email} has an account, we sent it a 6-digit code. It works for 10 minutes.`
          : 'Enter your email, the 6-digit code we sent you, and your new password.'
      }
      footer={
        <>
          Back to{' '}
          <Link to="/login" className="font-medium text-civic-300 underline underline-offset-4 hover:text-white">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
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
        <Field
          variant="dark"
          label="New password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.new_password}
          required
        />
        <Field
          variant="dark"
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={fieldErrors.confirm}
          required
        />
        <SubmitButton submitting={submitting}>{submitting ? 'Saving...' : 'Change password'}</SubmitButton>
      </form>
      <div className="mt-4">
        <ResendCode send={() => authApi.forgotPassword(email)} startWaiting={Boolean(state.justSent)} />
      </div>
    </AuthShell>
  )
}
