import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { AuthShell } from '../components/AuthShell'
import { Field } from '../components/Field'
import { FormError, SubmitButton } from '../components/FormParts'
import { describeError } from '../lib/api'

export function Login() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/'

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
        <SubmitButton submitting={submitting}>{submitting ? 'Logging in...' : 'Log in'}</SubmitButton>
      </form>
    </AuthShell>
  )
}
