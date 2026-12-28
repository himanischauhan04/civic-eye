import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, USER } from '../test/helpers'
import { ApiError, api, authApi, describeError, resetApiState, setSessionExpiredHandler } from './api'

function headersOf(call: { init?: RequestInit }): Record<string, string> {
  return (call.init?.headers ?? {}) as Record<string, string>
}

beforeEach(() => {
  resetApiState()
  document.cookie = 'csrftoken=test-csrf; path=/'
})

afterEach(() => {
  vi.unstubAllGlobals()
  document.cookie = 'csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
})

describe('api client', () => {
  it('sends the access token after login', async () => {
    const calls = mockFetch([
      { status: 200, body: { access: 'tok-1', user: USER } },
      { status: 200, body: USER },
    ])
    await authApi.login('asha@example.com', 'pw')
    await api.get('/api/auth/me/')
    expect(headersOf(calls[1]).Authorization).toBe('Bearer tok-1')
  })

  it('on 401 refreshes once and retries the request with the new token', async () => {
    const calls = mockFetch([
      { status: 401, body: { detail: 'expired' } }, // original request
      { status: 200, body: { access: 'tok-2' } }, // refresh
      { status: 200, body: USER }, // retry
    ])
    const result = await api.get('/api/auth/me/')
    expect(result).toEqual(USER)
    expect(calls.map((c) => c.url)).toEqual(['/api/auth/me/', '/api/auth/refresh/', '/api/auth/me/'])
    expect(headersOf(calls[2]).Authorization).toBe('Bearer tok-2')
  })

  it('sends the CSRF header on refresh', async () => {
    const calls = mockFetch([{ status: 401 }, { status: 200, body: { access: 'tok-2' } }, { status: 200, body: USER }])
    await api.get('/api/auth/me/')
    expect(headersOf(calls[1])['X-CSRFToken']).toBe('test-csrf')
  })

  it('fails and notifies the app when the refresh fails', async () => {
    const expired = vi.fn()
    setSessionExpiredHandler(expired)
    mockFetch([{ status: 401 }, { status: 401, body: { detail: 'Refresh token missing.' } }])
    await expect(api.get('/api/auth/me/')).rejects.toMatchObject({ status: 401 })
    expect(expired).toHaveBeenCalledOnce()
  })

  it('does not retry forever: a second 401 after a successful refresh is an error', async () => {
    const calls = mockFetch([{ status: 401 }, { status: 200, body: { access: 't' } }, { status: 401 }])
    await expect(api.get('/api/auth/me/')).rejects.toBeInstanceOf(ApiError)
    expect(calls).toHaveLength(3)
  })

  it('shares ONE refresh call between simultaneous 401s', async () => {
    const calls = mockFetch((url, init) => {
      if (url === '/api/auth/refresh/') return { status: 200, body: { access: 'tok-9' } }
      const token = (init?.headers as Record<string, string> | undefined)?.Authorization
      return token === 'Bearer tok-9' ? { status: 200, body: { ok: true } } : { status: 401 }
    })
    const results = await Promise.all([api.get('/api/a/'), api.get('/api/b/')])
    expect(results).toEqual([{ ok: true }, { ok: true }])
    expect(calls.filter((c) => c.url === '/api/auth/refresh/')).toHaveLength(1)
  })

  it('login does not try to refresh on a 401 (wrong password)', async () => {
    const calls = mockFetch([{ status: 401, body: { detail: 'Invalid email or password.' } }])
    await expect(authApi.login('a@b.com', 'x')).rejects.toMatchObject({ status: 401 })
    expect(calls).toHaveLength(1)
  })

  it('restoreSession returns null when there is no refresh cookie', async () => {
    mockFetch([{ status: 401, body: { detail: 'Refresh token missing.' } }])
    expect(await authApi.restoreSession()).toBeNull()
  })

  it('restoreSession returns the user when the refresh cookie is valid', async () => {
    mockFetch([
      { status: 200, body: { access: 'tok' } },
      { status: 200, body: USER },
    ])
    expect(await authApi.restoreSession()).toEqual(USER)
  })

  it('fetches a CSRF cookie first if it is missing', async () => {
    document.cookie = 'csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
    const calls = mockFetch((url) => {
      if (url === '/api/auth/csrf/') {
        document.cookie = 'csrftoken=fresh; path=/'
        return { status: 204 }
      }
      return { status: 204 }
    })
    await authApi.logout()
    expect(calls.map((c) => c.url)).toEqual(['/api/auth/csrf/', '/api/auth/logout/'])
    expect(headersOf(calls[1])['X-CSRFToken']).toBe('fresh')
  })
})

describe('api client: uploads and deletes', () => {
  it('sends FormData as it is, without a JSON content type', async () => {
    const calls = mockFetch([{ status: 201, body: { id: 5 } }])
    const form = new FormData()
    form.append('title', 'x')
    await api.post('/api/reports/', form)
    expect(calls[0].init?.body).toBe(form)
    expect(headersOf(calls[0])['Content-Type']).toBeUndefined()
  })

  it('still sends plain objects as JSON', async () => {
    const calls = mockFetch([{ status: 200, body: {} }])
    await api.patch('/api/reports/5/', { title: 'x' })
    expect(headersOf(calls[0])['Content-Type']).toBe('application/json')
    expect(calls[0].init?.body).toBe('{"title":"x"}')
  })

  it('delete returns nothing on 204', async () => {
    const calls = mockFetch([{ status: 204 }])
    expect(await api.delete('/api/reports/5/')).toBeUndefined()
    expect(calls[0].init?.method).toBe('DELETE')
  })
})

describe('describeError', () => {
  it('maps field errors from a 400', () => {
    const e = new ApiError(400, { email: ['Already exists.'], password: ['Too short.', 'Too common.'] })
    expect(describeError(e).fields).toEqual({ email: 'Already exists.', password: 'Too short. Too common.' })
  })

  it('has a friendly message for rate limiting', () => {
    expect(describeError(new ApiError(429, { detail: 'Throttled' })).message).toMatch(/too many attempts/i)
  })

  it('handles network failures', () => {
    expect(describeError(new TypeError('Failed to fetch')).message).toMatch(/cannot reach the server/i)
  })
})
