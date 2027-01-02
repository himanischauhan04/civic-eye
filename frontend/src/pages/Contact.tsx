import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { Field } from '../components/Field'
import { primaryButton, SelectField, secondaryButton, TextAreaField } from '../components/FormControls'
import { useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import { api, describeError } from '../lib/api'

const TOPICS = ['support', 'bug', 'feedback', 'other'] as const
type Topic = (typeof TOPICS)[number]

/** Contact & Support: the message is emailed to the site owner by POST /api/contact/ (no login needed). */
export function Contact() {
  const { t } = useI18n()
  const { user } = useAuth()
  const [params] = useSearchParams()
  const wanted = params.get('topic')
  const [name, setName] = useState(user?.display_name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [topic, setTopic] = useState<Topic>(TOPICS.includes(wanted as Topic) ? (wanted as Topic) : 'support')
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('') // honeypot: people never see this field
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [sending, setSending] = useState(false)
  const [filledFor, setFilledFor] = useState<number | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)

  // The session is restored a moment after the page opens: fill in the logged-in person's details once it is.
  if (user && filledFor !== user.id) {
    setFilledFor(user.id)
    setName((n) => n || user.display_name)
    setEmail((e) => e || user.email)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    setErrors({})
    setFormError('')
    try {
      await api.post('/api/contact/', { name, email, topic, message, website })
      setSentTo(email)
      setMessage('')
    } catch (e) {
      const { message: text, fields } = describeError(e)
      setFormError(text)
      setErrors(fields)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="page max-w-3xl!">
      <h1 className="page-title">{t('contact.title')}</h1>
      <p className="mt-2 text-base text-slate-600">{t('contact.lead')}</p>

      {sentTo ? (
        <div role="status" className="mt-6 rounded-lg border border-slate-200 bg-surface p-5">
          <h2 className="section-title">{t('contact.sent.title')}</h2>
          <p className="mt-1 text-slate-600">{t('contact.sent.text', { email: sentTo })}</p>
          <button type="button" className={`${secondaryButton} mt-4`} onClick={() => setSentTo(null)}>
            {t('contact.sentAgain')}
          </button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-6 space-y-4 rounded-lg border border-slate-200 bg-surface p-5">
          {formError && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {formError}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t('contact.name')}
              maxLength={100}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={errors.name}
            />
            <Field
              label={t('contact.email')}
              type="email"
              maxLength={254}
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
            />
          </div>
          <SelectField
            label={t('contact.topic')}
            value={topic}
            onChange={(e) => setTopic(e.target.value as Topic)}
            error={errors.topic}
          >
            {TOPICS.map((x) => (
              <option key={x} value={x}>
                {t(`contact.topic.${x}` as MessageKey)}
              </option>
            ))}
          </SelectField>
          <div>
            <TextAreaField
              label={t('contact.message')}
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              error={errors.message}
            />
            <p className="meta-text mt-1 text-right tabular-nums">{t('contact.count', { n: message.length })}</p>
          </div>
          {/* Honeypot: off screen, skipped by keyboard and screen readers. Bots fill every field they find. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label>
              Website
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={sending} className={primaryButton}>
              {sending ? t('contact.sending') : t('contact.send')}
            </button>
            <p className="meta-text max-w-sm">{t('contact.note')}</p>
          </div>
        </form>
      )}
    </div>
  )
}
