import { Field } from './Field'

/** A 6-digit code input: digits only, numeric keyboard on phones, and the browser can fill it from an SMS/email. */
export function CodeField({
  value,
  onChange,
  error,
}: {
  value: string
  onChange: (value: string) => void
  error?: string
}) {
  return (
    <Field
      variant="dark"
      label="6-digit code"
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      error={error}
      required
    />
  )
}
