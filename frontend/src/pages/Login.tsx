import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { AuthShell } from '../components/AuthShell'
import { Field } from '../components/Field'
import { FormError, SubmitButton } from '../components/FormParts'
import { describeError, isEmailNotVerified } from '../lib/api'

export function Login() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const locationState = location.state as { from?: string; notice?: string } | null
  const from = locationState?.from ?? '/'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)

  if (user) return <Navigate to={from} replace />

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setFieldErrors({})
    try {
      await login(email, password)
      navigate(from, { replace: true })
    } catch (e) {
      const unverifiedEmail = isEmailNotVerified(e)
      if (unverifiedEmail !== null) {
        navigate('/verify-email', {
          state: {
            email: unverifiedEmail || email,
            notice: 'Your email is not verified yet. Enter the code we sent you, or ask for a new one below.',
          },
        })
        return
      }
      const { message, fields } = describeError(e)
      setError(message)
      setFieldErrors(fields)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      title="Log in"
      subtitle="Welcome back. Log in to report problems and follow them until they are fixed."
      footer={
        <>
          New here?{' '}
          <Link to="/register" className="font-medium text-civic-300 underline underline-offset-4 hover:text-white">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {locationState?.notice && (
          <p role="status" className="rounded-lg border border-leaf-400/30 bg-leaf-400/10 p-3 text-sm text-leaf-300">
            {locationState.notice}
          </p>
        )}
        {error && <FormError message={error} />}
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
        <Field
          variant="dark"
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
          required
        />
        <div className="text-right text-sm">
          <Link to="/forgot-password" className="text-civic-300 underline underline-offset-4 hover:text-white">
            Forgot password?
          </Link>
        </div>
        <SubmitButton submitting={submitting}>{submitting ? 'Logging in...' : 'Log in'}</SubmitButton>
      </form>
    </AuthShell>
  )
}
