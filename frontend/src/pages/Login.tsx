import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { AuthShell } from '../components/AuthShell'
import { Field } from '../components/Field'
import { FormError, SubmitButton } from '../components/FormParts'
import { describeError, isEmailNotVerified } from '../lib/api'
import { useI18n } from '../i18n/context'

export function Login() {
  const { user, login } = useAuth()
  const { t } = useI18n()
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
            notice: t('auth.notVerified'),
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
      title={t('auth.login')}
      subtitle={t('auth.login.subtitle')}
      footer={
        <>
          {t('auth.newHere')}{' '}
          <Link to="/register" className="font-medium text-civic-300 underline underline-offset-4 hover:text-white">
            {t('auth.createAccount')}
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
          label={t('auth.email')}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldErrors.email}
          required
        />
        <Field
          variant="dark"
          label={t('auth.password')}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
          required
        />
        <div className="text-right text-sm">
          <Link to="/forgot-password" className="text-civic-300 underline underline-offset-4 hover:text-white">
            {t('auth.forgot')}
          </Link>
        </div>
        <SubmitButton submitting={submitting}>{submitting ? t('auth.loggingIn') : t('auth.login')}</SubmitButton>
      </form>
    </AuthShell>
  )
}
