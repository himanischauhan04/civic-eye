import { LocateFixed } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Field } from '../components/Field'
import { primaryButton, SelectField, TextAreaField, secondaryButton } from '../components/FormControls'
import { LocationPicker, type Point } from '../components/LocationPicker'
import { PhotoPicker } from '../components/PhotoPicker'
import { ApiError, describeError } from '../lib/api'
import { reportsApi } from '../lib/reports'
import type { Category } from '../types'

type Errors = Record<string, string>

function validate(values: {
  title: string
  category: string
  description: string
  files: File[]
  point: Point | null
}): Errors {
  // Quick checks so people get instant feedback. The server checks everything again.
  const errors: Errors = {}
  if (!values.title.trim()) errors.title = 'Enter a title.'
  if (!values.category) errors.category = 'Choose a category.'
  if (values.description.trim().length < 10) errors.description = 'Describe the problem in at least 10 characters.'
  if (values.files.length === 0) errors.images = 'Add at least one photo.'
  if (values.point === null) errors.location = 'Click the map to mark where the problem is.'
  return errors
}

export function NewReport() {
  const navigate = useNavigate()
  const [categories, setCategories] = useState<Category[]>([])
  const [categoriesFailed, setCategoriesFailed] = useState(false)

  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('')
  const [description, setDescription] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [point, setPoint] = useState<Point | null>(null)
  const [focus, setFocus] = useState<Point | null>(null) // set to move the map's camera
  const [address, setAddress] = useState('')
  const [anonymous, setAnonymous] = useState(false)

  const [errors, setErrors] = useState<Errors>({})
  const [formError, setFormError] = useState('')
  const [locating, setLocating] = useState(false)
  const [locationNote, setLocationNote] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let cancelled = false
    reportsApi
      .categories()
      .then((data) => !cancelled && setCategories(data))
      .catch(() => !cancelled && setCategoriesFailed(true))
    return () => {
      cancelled = true
    }
  }, [])

  function choosePoint(next: Point) {
    setPoint(next)
    setErrors((current) => ({ ...current, location: '', latitude: '', longitude: '' }))
  }

  function findMyLocation() {
    setLocationNote('')
    if (!('geolocation' in navigator)) {
      setLocationNote('Your browser cannot share its location. Click the map to mark the spot instead.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const here = { latitude: position.coords.latitude, longitude: position.coords.longitude }
        choosePoint(here)
        setFocus(here)
        setLocating(false)
      },
      (error) => {
        setLocating(false)
        setLocationNote(
          error.code === error.PERMISSION_DENIED
            ? 'Location permission was denied. Allow it in your browser, or click the map to mark the spot.'
            : 'Could not find your location. Click the map to mark the spot instead.',
        )
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  const locationError = errors.location || errors.latitude || errors.longitude

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError('')
    const found = validate({ title, category, description, files, point })
    setErrors(found)
    if (Object.keys(found).length > 0) return

    const form = new FormData()
    form.append('title', title.trim())
    form.append('description', description.trim())
    form.append('category', category)
    // validate() has already made sure there is a point. 6 decimals is about 10 cm.
    form.append('latitude', point!.latitude.toFixed(6))
    form.append('longitude', point!.longitude.toFixed(6))
    if (address.trim()) form.append('address', address.trim())
    if (anonymous) form.append('is_anonymous', 'true')
    files.forEach((file) => form.append('images', file))

    setSubmitting(true)
    try {
      const created = await reportsApi.create(form)
      navigate(`/reports/${created.id}`)
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) {
        // The server's message says how long to wait ("Daily limit of 10 reports reached...").
        setFormError((e.data as { detail?: string } | null)?.detail ?? 'You are sending reports too quickly.')
      } else {
        const { message, fields } = describeError(e)
        setFormError(message)
        setErrors(fields)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <h1 className="page-title">Report a problem</h1>
      <p className="mt-1 text-slate-600">Add a photo and the place. Everyone can see your report once you send it.</p>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="mt-6 space-y-5 rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm sm:p-7"
      >
        {formError && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {formError}
          </p>
        )}

        <Field
          label="Title"
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          error={errors.title}
          required
        />

        <SelectField
          label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          error={errors.category}
          required
        >
          <option value="">Choose a category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </SelectField>
        {categoriesFailed && <p className="text-sm text-red-600">Could not load the categories. Refresh the page.</p>}

        <TextAreaField
          label="Description"
          maxLength={2000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          error={errors.description}
          hint={`${description.length} / 2000. Say what is wrong and how it affects people.`}
          required
        />

        <PhotoPicker files={files} onChange={setFiles} error={errors.images} />

        <fieldset className="space-y-3">
          <legend className="text-sm font-medium text-slate-700">Location</legend>
          <button type="button" onClick={findMyLocation} disabled={locating} className={secondaryButton}>
            <LocateFixed aria-hidden="true" size={18} />
            {locating ? 'Finding your location...' : 'Use my current location'}
          </button>
          {locationNote && (
            <p role="status" className="text-sm text-amber-800">
              {locationNote}
            </p>
          )}
          <LocationPicker value={point} onChange={choosePoint} focus={focus} invalid={Boolean(locationError)} />
          <p className="text-sm text-slate-700" aria-live="polite">
            {point
              ? `Chosen spot: ${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`
              : 'No spot chosen yet. Click the map to drop a pin, then drag it to adjust.'}
          </p>
          {locationError && (
            <p role="alert" className="text-sm text-red-600">
              {locationError}
            </p>
          )}
          <Field
            label="Address or landmark (optional)"
            maxLength={255}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            error={errors.address}
          />
        </fieldset>

        <div>
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={anonymous}
              onChange={(e) => setAnonymous(e.target.checked)}
              aria-describedby="anonymous-help"
              className="size-4 accent-civic-600"
            />
            Post anonymously
          </label>
          <p id="anonymous-help" className="mt-1 text-xs text-slate-500">
            The public sees “Anonymous”. Moderators can still see your account, to prevent spam.
          </p>
        </div>

        <button type="submit" disabled={submitting} className={`${primaryButton} w-full sm:w-auto`}>
          {submitting ? 'Sending...' : 'Send report'}
        </button>
      </form>
    </div>
  )
}
