import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useI18n } from '../i18n/context'
import { AuthShell } from '../components/AuthShell'
import { Field } from '../components/Field'
import { FormError, SubmitButton } from '../components/FormParts'
import { describeError } from '../lib/api'

export function Register() {
  const { user, register } = useAuth()
  const { t } = useI18n()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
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
    if (password !== confirm) {
      // A convenience check for the user. The server still validates everything that matters.
      setFieldErrors({ confirm: t('auth.mismatch') })
      return
    }
    setSubmitting(true)
    try {
      await register(email, displayName, password)
      // Not logged in yet: the account unlocks when the emailed code is entered.
      navigate('/verify-email', { replace: true, state: { email, justSent: true } })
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
      title={t('auth.register.title')}
      subtitle={t('auth.register.subtitle')}
      footer={
        <>
          {t('auth.alreadyRegistered')}{' '}
          <Link to="/login" className="font-medium text-civic-300 underline underline-offset-4 hover:text-white">
            {t('auth.login')}
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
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
          label={t('auth.displayName')}
          autoComplete="nickname"
          maxLength={50}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          error={fieldErrors.display_name}
          required
        />
        <Field
          variant="dark"
          label={t('auth.password')}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
          required
        />
        <Field
          variant="dark"
          label={t('auth.confirmPassword')}
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={fieldErrors.confirm}
          required
        />
        <p className="text-xs leading-relaxed text-slate-400">
          Use at least 8 characters. Avoid common passwords and anything similar to your email.
        </p>
        <SubmitButton submitting={submitting}>{submitting ? t('auth.creating') : t('auth.register')}</SubmitButton>
      </form>
    </AuthShell>
  )
}
