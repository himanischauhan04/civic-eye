import { vi } from 'vitest'

export interface FakeReply {
  status: number
  body?: unknown
}

/**
 * Replaces the global fetch with a fake. Each call takes the next reply from the queue
 * (or calls a function to decide), and every request is recorded so tests can inspect it.
 */
export function mockFetch(replies: FakeReply[] | ((url: string, init?: RequestInit) => FakeReply)) {
  const calls: { url: string; init?: RequestInit }[] = []
  const queue = Array.isArray(replies) ? [...replies] : null
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    const reply = queue ? queue.shift() : (replies as (u: string, i?: RequestInit) => FakeReply)(url, init)
    if (!reply) throw new Error(`Unexpected fetch call: ${init?.method ?? 'GET'} ${url}`)
    return new Response(reply.status === 204 ? null : JSON.stringify(reply.body ?? {}), { status: reply.status })
  })
  vi.stubGlobal('fetch', fn)
  return calls
}

export const USER = {
  id: 1,
  email: 'asha@example.com',
  display_name: 'Asha',
  role: 'citizen' as const,
  date_joined: '2026-12-27T09:30:00Z',
}
