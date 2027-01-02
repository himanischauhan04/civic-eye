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

export const CATEGORIES = [
  { id: 1, name: 'Pothole', slug: 'pothole', icon: 'construction' },
  { id: 2, name: 'Garbage', slug: 'garbage', icon: 'trash-2' },
]

export function summary(overrides: Record<string, unknown> = {}) {
  return {
    id: 12,
    title: 'Pothole near college gate',
    category: CATEGORIES[0],
    status: 'PENDING',
    latitude: 15.4909,
    longitude: 73.8278,
    address: 'NIT Goa Road',
    thumbnail: 'http://localhost/media/a.jpg',
    reporter: { id: 1, display_name: 'Asha' },
    is_anonymous: false,
    created_at: '2026-12-27T09:30:00Z',
    vote_counts: { STILL_EXISTS: 0, ALREADY_FIXED: 0, INCORRECT: 0 },
    comments_count: 0,
    ...overrides,
  }
}

export function detail(overrides: Record<string, unknown> = {}) {
  return {
    ...summary(),
    description: 'A deep pothole that damages two-wheelers.',
    images: [
      { id: 1, url: 'http://localhost/media/a.jpg', position: 0 },
      { id: 2, url: 'http://localhost/media/b.jpg', position: 1 },
    ],
    updated_at: '2026-12-27T09:30:00Z',
    resolved_at: null,
    history: [
      {
        old_status: '',
        new_status: 'PENDING',
        changed_by: { id: 1, display_name: 'Asha' },
        note: '',
        changed_at: '2026-12-27T09:30:00Z',
      },
    ],
    permissions: { can_edit: false, can_delete: false, can_change_status: false, allowed_next_statuses: [] },
    community: {
      can_vote: false,
      can_comment: false,
      can_follow: false,
      my_vote: null,
      is_following: false,
      followers_count: 0,
    },
    ...overrides,
  }
}

export function page(results: unknown[], count = results.length) {
  return { count, next: null, previous: null, results }
}
