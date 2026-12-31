/**
 * The ONE place that talks to the Django backend.
 *
 * Security design (see docs/API_CONTRACT.md section 2):
 *  - The short-lived access token lives only in a variable in this module. Never in localStorage:
 *    any script injected into the page (XSS) can read everything in localStorage. After a page reload
 *    the variable is empty, and the app simply asks the server for a new token (restoreSession).
 *  - The long-lived refresh token lives in an HttpOnly cookie. JavaScript cannot read it; the browser
 *    attaches it by itself to /api/auth/ requests.
 */
import type { AuthResponse, User } from '../types'

export class ApiError extends Error {
  status: number
  data: unknown

  constructor(status: number, data: unknown) {
    const detail =
      typeof data === 'object' && data !== null && 'detail' in data ? (data as { detail: unknown }).detail : null
    super(detail ? String(detail) : `HTTP ${status}`)
    this.status = status
    this.data = data
  }
}

let accessToken: string | null = null
let onSessionExpired: (() => void) | null = null

export function setSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired = handler
}

/** Clears module state. Only tests need this. */
export function resetApiState() {
  accessToken = null
  onSessionExpired = null
  refreshInFlight = null
}

function getCookie(name: string): string | null {
  const match = document.cookie.split('; ').find((row) => row.startsWith(`${name}=`))
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null
}

/** Django's CSRF protection: the csrftoken cookie must be echoed back in the X-CSRFToken header. */
async function csrfHeader(): Promise<Record<string, string>> {
  if (!getCookie('csrftoken')) {
    await fetch('/api/auth/csrf/')
  }
  const token = getCookie('csrftoken')
  return token ? { 'X-CSRFToken': token } : {}
}

// If several requests get a 401 at the same moment, they must share ONE refresh call.
// Refresh tokens rotate (each is single-use), so two parallel refreshes would invalidate each other
// and log the user out.
let refreshInFlight: Promise<boolean> | null = null

export function refreshAccessToken(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = doRefresh().finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight
}

async function doRefresh(): Promise<boolean> {
  try {
    const response = await fetch('/api/auth/refresh/', { method: 'POST', headers: await csrfHeader() })
    if (response.ok) {
      const data = (await response.json()) as { access: string }
      accessToken = data.access
      return true
    }
  } catch {
    // network error: treat like a failed refresh
  }
  accessToken = null
  onSessionExpired?.()
  return false
}

interface RequestOptions {
  method?: string
  body?: unknown
  /** false for endpoints that must not send or retry with a token (login, register). */
  auth?: boolean
}

async function request<T>(path: string, options: RequestOptions = {}, isRetry = false): Promise<T> {
  const { method = 'GET', body, auth = true } = options
  const headers: Record<string, string> = {}
  // FormData (file uploads) is sent as it is: the browser adds the right multipart Content-Type itself.
  const isForm = body instanceof FormData
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json'
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`

  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  })

  if (response.status === 401 && auth && !isRetry) {
    if (await refreshAccessToken()) {
      return request<T>(path, options, true)
    }
  }

  if (response.status === 204) return undefined as T

  let data: unknown = null
  try {
    data = await response.json()
  } catch {
    // body was not JSON
  }
  if (!response.ok) throw new ApiError(response.status, data)
  return data as T
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body }),
  delete: <T = void>(path: string) => request<T>(path, { method: 'DELETE' }),
}

export const authApi = {
  /** Creates a locked account and emails a 6-digit code. It does NOT log in: see verifyEmail. */
  async register(email: string, display_name: string, password: string): Promise<void> {
    await request<{ email: string; detail: string }>('/api/auth/register/', {
      method: 'POST',
      body: { email, display_name, password },
      auth: false,
    })
  },

  /** The emailed code unlocks the account and logs the person in. */
  async verifyEmail(email: string, code: string): Promise<User> {
    const data = await request<AuthResponse>('/api/auth/verify-email/', {
      method: 'POST',
      body: { email, code },
      auth: false,
    })
    accessToken = data.access
    return data.user
  },

  async resendCode(email: string): Promise<string> {
    const data = await request<{ detail: string }>('/api/auth/resend-code/', {
      method: 'POST',
      body: { email },
      auth: false,
    })
    return data.detail
  },

  async forgotPassword(email: string): Promise<string> {
    const data = await request<{ detail: string }>('/api/auth/forgot-password/', {
      method: 'POST',
      body: { email },
      auth: false,
    })
    return data.detail
  },

  async resetPassword(email: string, code: string, new_password: string): Promise<string> {
    const data = await request<{ detail: string }>('/api/auth/reset-password/', {
      method: 'POST',
      body: { email, code, new_password },
      auth: false,
    })
    return data.detail
  },

  async login(email: string, password: string): Promise<User> {
    const data = await request<AuthResponse>('/api/auth/login/', {
      method: 'POST',
      body: { email, password },
      auth: false,
    })
    accessToken = data.access
    return data.user
  },

  async logout(): Promise<void> {
    try {
      await fetch('/api/auth/logout/', { method: 'POST', headers: await csrfHeader() })
    } finally {
      accessToken = null // even if the network call failed, forget the token locally
    }
  },

  /** Called once when the app starts: turns the refresh cookie (if any) into a logged-in user. */
  async restoreSession(): Promise<User | null> {
    if (!(await refreshAccessToken())) return null
    return request<User>('/api/auth/me/')
  },

  updateProfile: (display_name: string) => api.patch<User>('/api/auth/me/', { display_name }),
}

/** Turns any error into text for people plus per-field messages for forms. */
export function describeError(error: unknown): { message: string; fields: Record<string, string> } {
  if (error instanceof ApiError) {
    const data = error.data as Record<string, unknown> | null
    if (error.status === 429 && data && typeof data === 'object' && 'retry_after' in data) {
      return { message: String(data.detail), fields: {} } // our own "wait N seconds before another code"
    }
    if (error.status === 429) {
      return { message: 'Too many attempts. Please wait a minute and try again.', fields: {} }
    }
    if (error.status === 400 && data && typeof data === 'object' && Object.keys(data).join() === 'detail') {
      return { message: String(data.detail), fields: {} } // a plain message, not a form field
    }
    if (error.status === 400 && data && typeof data === 'object') {
      const fields: Record<string, string> = {}
      for (const [key, value] of Object.entries(data)) {
        fields[key] = Array.isArray(value) ? value.join(' ') : String(value)
      }
      return { message: 'Please fix the highlighted fields.', fields }
    }
    if (data && typeof data === 'object' && 'detail' in data) {
      return { message: String(data.detail), fields: {} }
    }
    return { message: `Something went wrong (error ${error.status}).`, fields: {} }
  }
  return { message: 'Cannot reach the server. Check your connection and try again.', fields: {} }
}

/** True when login failed only because the email has not been verified yet. */
export function isEmailNotVerified(error: unknown): string | null {
  if (error instanceof ApiError && error.status === 403) {
    const data = error.data as { code?: string; email?: string } | null
    if (data?.code === 'email_not_verified') return data.email ?? ''
  }
  return null
}
