import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { AuthShell } from '../components/AuthShell'
import { Field } from '../components/Field'
import { FormError, SubmitButton } from '../components/FormParts'
import { authApi, describeError } from '../lib/api'

export function ForgotPassword() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)

  if (user) return <Navigate to="/" replace />

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setFieldErrors({})
    try {
      await authApi.forgotPassword(email)
      // The answer is the same whether or not the address has an account, so we always move on.
      navigate('/reset-password', { state: { email, justSent: true } })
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
      title="Forgot your password?"
      subtitle="Enter your email and we will send you a 6-digit code to choose a new password."
      footer={
        <>
          Remembered it?{' '}
          <Link to="/login" className="font-medium text-civic-300 underline underline-offset-4 hover:text-white">
            Log in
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
        <SubmitButton submitting={submitting}>{submitting ? 'Sending...' : 'Send me a code'}</SubmitButton>
      </form>
    </AuthShell>
  )
}
