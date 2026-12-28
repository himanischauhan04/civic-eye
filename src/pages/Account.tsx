import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/context'
import { Field } from '../components/Field'
import { authApi, describeError } from '../lib/api'

export function Account() {
  const { user, setUser } = useAuth()
  const [displayName, setDisplayName] = useState(user?.display_name ?? '')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  if (!user) return null // ProtectedRoute guarantees a user; this keeps TypeScript happy

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setMessage('')
    setError('')
    try {
      setUser(await authApi.updateProfile(displayName))
      setMessage('Saved.')
    } catch (e) {
      const { message: text, fields } = describeError(e)
      setError(fields.display_name ?? text)
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-bold">Your account</h1>
      <dl className="mt-6 space-y-1 text-sm">
        <div className="flex gap-2">
          <dt className="w-24 text-slate-500">Email</dt>
          <dd>{user.email}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-24 text-slate-500">Role</dt>
          <dd>{user.role}</dd>
        </div>
      </dl>
      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <Field
          label="Display name"
          maxLength={50}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          error={error}
        />
        <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 text-white hover:bg-brand-700">
          Save
        </button>
        {message && (
          <p role="status" className="text-sm text-green-700">
            {message}
          </p>
        )}
      </form>
    </div>
  )
}
