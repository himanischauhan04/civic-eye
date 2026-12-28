import { LocateFixed } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Field } from '../components/Field'
import { primaryButton, SelectField, TextAreaField, secondaryButton } from '../components/FormControls'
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
  latitude: string
  longitude: string
}): Errors {
  // Quick checks so people get instant feedback. The server checks everything again.
  const errors: Errors = {}
  if (!values.title.trim()) errors.title = 'Enter a title.'
  if (!values.category) errors.category = 'Choose a category.'
  if (values.description.trim().length < 10) errors.description = 'Describe the problem in at least 10 characters.'
  if (values.files.length === 0) errors.images = 'Add at least one photo.'
  const lat = Number(values.latitude)
  const lon = Number(values.longitude)
  if (values.latitude.trim() === '' || Number.isNaN(lat) || lat < -90 || lat > 90) {
    errors.latitude = 'Enter a latitude between -90 and 90.'
  }
  if (values.longitude.trim() === '' || Number.isNaN(lon) || lon < -180 || lon > 180) {
    errors.longitude = 'Enter a longitude between -180 and 180.'
  }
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
  const [latitude, setLatitude] = useState('')
  const [longitude, setLongitude] = useState('')
  const [address, setAddress] = useState('')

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

  function findMyLocation() {
    setLocationNote('')
    if (!('geolocation' in navigator)) {
      setLocationNote('Your browser cannot share its location. Type the coordinates instead.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude.toFixed(6))
        setLongitude(position.coords.longitude.toFixed(6))
        setErrors((current) => ({ ...current, latitude: '', longitude: '' }))
        setLocating(false)
      },
      (error) => {
        setLocating(false)
        setLocationNote(
          error.code === error.PERMISSION_DENIED
            ? 'Location permission was denied. Allow it in your browser, or type the coordinates instead.'
            : 'Could not find your location. Type the coordinates instead.',
        )
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError('')
    const found = validate({ title, category, description, files, latitude, longitude })
    setErrors(found)
    if (Object.keys(found).length > 0) return

    const form = new FormData()
    form.append('title', title.trim())
    form.append('description', description.trim())
    form.append('category', category)
    form.append('latitude', latitude.trim())
    form.append('longitude', longitude.trim())
    if (address.trim()) form.append('address', address.trim())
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
      <h1 className="font-display text-3xl font-bold text-slate-900">Report a problem</h1>
      <p className="mt-1 text-slate-600">Add a photo and the place. Everyone can see your report once you send it.</p>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="mt-6 space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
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
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Latitude"
              inputMode="decimal"
              placeholder="15.4909"
              value={latitude}
              onChange={(e) => setLatitude(e.target.value)}
              error={errors.latitude}
              required
            />
            <Field
              label="Longitude"
              inputMode="decimal"
              placeholder="73.8278"
              value={longitude}
              onChange={(e) => setLongitude(e.target.value)}
              error={errors.longitude}
              required
            />
          </div>
          <p className="text-xs text-slate-500">
            Tip: in Google Maps or OpenStreetMap, right-click the spot to copy its coordinates. Picking the spot on a
            map is coming soon.
          </p>
          <Field
            label="Address or landmark (optional)"
            maxLength={255}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            error={errors.address}
          />
        </fieldset>

        <button type="submit" disabled={submitting} className={`${primaryButton} w-full sm:w-auto`}>
          {submitting ? 'Sending...' : 'Send report'}
        </button>
      </form>
    </div>
  )
}
