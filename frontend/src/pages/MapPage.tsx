import { LocateFixed, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Circle, Marker, Popup, useMap, useMapEvents } from 'react-leaflet'
import { MapBase } from '../components/MapBase'
import { StatusBadge } from '../components/StatusBadge'
import { describeError } from '../lib/api'
import {
  boxToBounds,
  DEFAULT_RADIUS,
  formatDistance,
  RADIUS_OPTIONS,
  toBBox,
  viewFromParams,
  zoomForRadius,
} from '../lib/map'
import { statusPin, youAreHere } from '../lib/pins'
import { reportsApi } from '../lib/reports'
import { STATUS_LABELS, type Category, type MapResponse, type NearbyReport, type ReportStatus } from '../types'

const STATUS_KEYS = Object.keys(STATUS_LABELS) as ReportStatus[]
const PIN_COLOURS: Record<ReportStatus, string> = {
  PENDING: '#f59e0b',
  UNDER_REVIEW: '#0ea5e9',
  ACKNOWLEDGED: '#6366f1',
  IN_PROGRESS: '#8b5cf6',
  RESOLVED: '#10b981',
  REJECTED: '#64748b',
}

interface Near {
  latitude: number
  longitude: number
  radius: number
}

/** Tells the page which part of the world is on screen, now and after every pan or zoom. */
function ViewWatcher({ onChange }: { onChange: (bbox: string | null) => void }) {
  const map = useMapEvents({ moveend: () => report() })
  function report() {
    const b = map.getBounds()
    onChange(
      toBBox({
        west: b.getWest(),
        south: b.getSouth(),
        east: b.getEast(),
        north: b.getNorth(),
      }),
    )
  }
  useEffect(report, []) // eslint-disable-line react-hooks/exhaustive-deps -- once, for the first view
  return null
}

/** The blue dot, the radius circle, and the camera move when "near me" is switched on or the radius changes. */
function NearLayer({ near }: { near: Near }) {
  const map = useMap()
  useEffect(() => {
    map.flyTo([near.latitude, near.longitude], zoomForRadius(near.radius), {
      duration: 0.8,
    })
  }, [map, near])
  return (
    <>
      <Circle
        center={[near.latitude, near.longitude]}
        radius={near.radius}
        pathOptions={{ color: '#0d9488', weight: 2, fillOpacity: 0.08 }}
        interactive={false}
      />
      <Marker position={[near.latitude, near.longitude]} icon={youAreHere} interactive={false} keyboard={false} />
    </>
  )
}

const selectClass =
  'h-10 rounded-lg border border-slate-300 bg-surface px-3 text-sm text-slate-900 focus-visible:border-civic-500'

export function MapPage() {
  const [params, setParams] = useSearchParams()
  const category = params.get('category') ?? ''
  const status = (params.get('status') ?? '') as ReportStatus | ''
  // "See on the map" links carry ?lat=&lng=&zoom=. We read them once, for the opening view.
  const [startView] = useState(() => viewFromParams(params))
  // With no place in the address, the map opens fitted to where the reports are. We ask once, at the start, using
  // the filters from the address, and never move the map again by ourselves (it would fight with the person).
  const [firstFilters] = useState({ category, status })
  const [opening, setOpening] = useState<
    { state: 'loading' } | { state: 'ready'; fit: ReturnType<typeof boxToBounds> }
  >(startView ? { state: 'ready', fit: null } : { state: 'loading' })

  const [categories, setCategories] = useState<Category[]>([])
  const [bbox, setBbox] = useState<string | null>(null)
  const [markers, setMarkers] = useState<{
    key: string
    data: MapResponse | null
  } | null>(null)
  const [near, setNear] = useState<Near | null>(null)
  const [nearby, setNearby] = useState<{
    key: string
    data: NearbyReport[] | null
    count: number
    error: string
  } | null>(null)
  const [locating, setLocating] = useState(false)
  const [note, setNote] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null) // the pin whose popup is open

  useEffect(() => {
    let cancelled = false
    reportsApi
      .categories()
      .then((data) => !cancelled && setCategories(data))
      .catch(() => undefined) // the filter just stays empty; the map still works
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (startView) return
    let cancelled = false
    reportsApi
      .extent(firstFilters)
      .then((result) => !cancelled && setOpening({ state: 'ready', fit: boxToBounds(result.bbox) }))
      .catch(() => !cancelled && setOpening({ state: 'ready', fit: null })) // fall back to the default centre
    return () => {
      cancelled = true
    }
  }, [startView, firstFilters])

  // Pins for the visible box. The timer waits until panning stops, so a drag sends one request, not fifty.
  const markersKey = bbox ? `${bbox}|${category}|${status}` : null
  useEffect(() => {
    if (!bbox || !markersKey) return
    let cancelled = false
    const timer = setTimeout(() => {
      reportsApi
        .map(bbox, { category, status })
        .then((data) => !cancelled && setMarkers({ key: markersKey, data }))
        .catch(() => !cancelled && setMarkers({ key: markersKey, data: null }))
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [bbox, markersKey, category, status])

  // The "near me" list.
  const nearKey = near ? `${near.latitude},${near.longitude},${near.radius}|${category}|${status}` : null
  useEffect(() => {
    if (!near || !nearKey) return
    let cancelled = false
    reportsApi
      .nearby(near.latitude, near.longitude, near.radius, { category, status })
      .then(
        (page) =>
          !cancelled &&
          setNearby({
            key: nearKey,
            data: page.results,
            count: page.count,
            error: '',
          }),
      )
      .catch(
        (e) =>
          !cancelled &&
          setNearby({
            key: nearKey,
            data: null,
            count: 0,
            error: describeError(e).message,
          }),
      )
    return () => {
      cancelled = true
    }
  }, [near, nearKey, category, status])

  function setFilter(name: 'category' | 'status', value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    setParams(next, { replace: true })
  }

  function findNearMe() {
    setNote('')
    if (!('geolocation' in navigator)) {
      setNote('Your browser cannot share its location.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false)
        setNear({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          radius: near?.radius ?? DEFAULT_RADIUS,
        })
      },
      (error) => {
        setLocating(false)
        setNote(
          error.code === error.PERMISSION_DENIED
            ? 'Location permission was denied. Allow it in your browser to see reports near you.'
            : 'Could not find your location. Try again, or move the map yourself.',
        )
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  const categoryName = useMemo(() => new Map(categories.map((c) => [c.slug, c.name])), [categories])
  // While a new box loads we keep drawing the previous pins, so the map does not flash empty at every pan.
  const shownMarkers = markers
  const markersLoading = markersKey !== null && (!markers || markers.key !== markersKey)
  const shownNearby = nearby && nearby.key === nearKey ? nearby : null

  return (
    <div className="flex flex-1 flex-col">
      <h1 className="sr-only">Map of reported problems</h1>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-surface px-4 py-3 sm:px-6">
        <select
          aria-label="Category"
          value={category}
          onChange={(e) => setFilter('category', e.target.value)}
          className={selectClass}
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Status"
          value={status}
          onChange={(e) => setFilter('status', e.target.value)}
          className={selectClass}
        >
          <option value="">All statuses</option>
          {STATUS_KEYS.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {near && (
            <>
              <select
                aria-label="Distance"
                value={near.radius}
                onChange={(e) => setNear({ ...near, radius: Number(e.target.value) })}
                className={selectClass}
              >
                {RADIUS_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    Within {r.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setNear(null)}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-800 hover:bg-slate-100"
              >
                <X aria-hidden="true" size={16} />
                Clear near me
              </button>
            </>
          )}
          {!near && (
            <button
              type="button"
              onClick={findNearMe}
              disabled={locating}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-civic-600 px-4 text-sm font-semibold text-white hover:bg-civic-700 disabled:opacity-60"
            >
              <LocateFixed aria-hidden="true" size={17} />
              {locating ? 'Finding you...' : 'Reports near me'}
            </button>
          )}
        </div>
        {note && (
          <p role="status" className="w-full text-sm text-amber-800">
            {note}
          </p>
        )}
      </div>

      <div className="relative flex flex-1 flex-col lg:flex-row">
        <div className="relative isolate min-h-[28rem] flex-1">
          <div className="absolute inset-0">
            {opening.state === 'loading' ? (
              <p role="status" className="grid size-full place-items-center bg-slate-100 text-sm text-slate-600">
                Finding reports...
              </p>
            ) : (
              <MapBase
                label="Map of reported problems"
                latitude={startView?.latitude}
                longitude={startView?.longitude}
                zoom={startView?.zoom}
                fitBounds={opening.fit ?? undefined}
              >
                <ViewWatcher onChange={setBbox} />
                {near && <NearLayer near={near} />}
                {shownMarkers?.data?.results.map((m) => (
                  <Marker
                    key={m.id}
                    position={[m.latitude, m.longitude]}
                    icon={statusPin(m.status, m.id === selectedId)}
                    title={m.title}
                    zIndexOffset={m.id === selectedId ? 1000 : 0} // the open one is drawn above pins that overlap it
                    eventHandlers={{
                      popupopen: () => setSelectedId(m.id),
                      popupclose: () => setSelectedId((current) => (current === m.id ? null : current)),
                    }}
                  >
                    <Popup>
                      <div className="min-w-44 space-y-1.5">
                        <p className="font-display text-base font-bold leading-snug text-slate-900">{m.title}</p>
                        <p className="flex items-center gap-2 text-sm text-slate-600">
                          <StatusBadge status={m.status} />
                          {categoryName.get(m.category) ?? m.category}
                        </p>
                        <Link
                          to={`/reports/${m.id}`}
                          className="inline-block text-sm font-semibold text-civic-600 underline"
                        >
                          View report
                        </Link>
                      </div>
                    </Popup>
                  </Marker>
                ))}
              </MapBase>
            )}
          </div>
          {shownMarkers?.data?.truncated && (
            <p
              role="status"
              className="absolute left-1/2 top-3 z-[1000] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-lg bg-surface px-3 py-2 text-center text-sm text-slate-800 shadow-md"
            >
              Showing the newest {shownMarkers.data.results.length} reports here. Zoom in to see the rest.
            </p>
          )}
        </div>

        <aside
          aria-label="Reports"
          className="border-t border-slate-200 bg-surface lg:relative lg:w-80 lg:shrink-0 lg:border-l lg:border-t-0"
        >
          <div className="space-y-4 p-4 lg:absolute lg:inset-0 lg:overflow-y-auto">
            {near ? (
              <NearbyList near={near} result={shownNearby} />
            ) : (
              <>
                <p aria-live="polite" className="text-sm text-slate-700">
                  {markersLoading
                    ? 'Loading reports...'
                    : shownMarkers?.data
                      ? `${shownMarkers.data.count} ${shownMarkers.data.count === 1 ? 'report' : 'reports'} in this view`
                      : 'Could not load reports. Move the map to try again.'}
                </p>
                <ul className="space-y-1.5 text-sm text-slate-700" aria-label="Pin colours">
                  {STATUS_KEYS.map((s) => (
                    <li key={s} className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="size-3 rounded-full"
                        style={{ backgroundColor: PIN_COLOURS[s] }}
                      />
                      {STATUS_LABELS[s]}
                    </li>
                  ))}
                </ul>
                <p className="text-sm text-slate-600">
                  Click a pin to read about the problem. Press "Reports near me" to list the closest ones.
                </p>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}

function NearbyList({
  near,
  result,
}: {
  near: Near
  result: { data: NearbyReport[] | null; count: number; error: string } | null
}) {
  const label = RADIUS_OPTIONS.find((r) => r.value === near.radius)?.label ?? `${near.radius} m`
  if (!result) return <p className="text-sm text-slate-700">Looking for reports near you...</p>
  if (result.error || !result.data)
    return (
      <p role="alert" className="text-sm text-red-700">
        {result.error || 'Could not load nearby reports.'}
      </p>
    )
  if (result.data.length === 0)
    return (
      <p className="text-sm text-slate-700">
        No reports within {label} of you. Try a larger distance, or clear the filters.
      </p>
    )
  return (
    <div>
      <h2 className="font-display text-base font-bold text-slate-900">
        {result.count} {result.count === 1 ? 'report' : 'reports'} within {label}
      </h2>
      {result.count > result.data.length && (
        <p className="mt-1 text-xs text-slate-600">Showing the nearest {result.data.length}.</p>
      )}
      <ul className="mt-3 divide-y divide-slate-200">
        {result.data.map((r) => (
          <li key={r.id} className="py-3">
            <Link to={`/reports/${r.id}`} className="font-medium text-slate-900 underline-offset-4 hover:underline">
              {r.title}
            </Link>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <StatusBadge status={r.status} />
              <span>{r.category.name}</span>
              <span aria-hidden="true">·</span>
              <span>{formatDistance(r.distance_m)} away</span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}
