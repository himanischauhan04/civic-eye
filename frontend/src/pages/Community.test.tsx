import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApiState } from '../lib/api'
import { CATEGORIES, detail, mockFetch, page, summary, USER } from '../test/helpers'
import { resetMap } from '../test/mockLeaflet'
import { renderApp } from '../test/renderApp'

vi.mock('react-leaflet', async () => (await import('../test/mockLeaflet')).reactLeafletMock)

beforeEach(() => {
  resetMap()
  resetApiState()
  document.cookie = 'csrftoken=test-csrf; path=/'
})
afterEach(() => vi.unstubAllGlobals())

type Reply = { status: number; body?: unknown }
type Handler = (url: string, init?: RequestInit) => Reply | undefined

const OTHER = { id: 2, display_name: 'Ravi' }
const COUNTS = { STILL_EXISTS: 0, ALREADY_FIXED: 0, INCORRECT: 0 }
const community = (over: Record<string, unknown> = {}) => ({
  can_vote: true,
  can_comment: true,
  can_follow: true,
  my_vote: null,
  is_following: false,
  followers_count: 1,
  ...over,
})
const vote = (kind: string, images: unknown[] = []) => ({
  id: 5,
  kind,
  user: { id: 1, display_name: 'Asha' },
  images,
  created_at: '2026-12-28T09:00:00Z',
  updated_at: '2026-12-28T09:00:00Z',
})
const comment = (over: Record<string, unknown> = {}) => ({
  id: 31,
  author: OTHER,
  body: 'I saw this too.',
  is_hidden: false,
  hidden_at: null,
  hidden_by: null,
  images: [],
  created_at: '2026-12-28T10:00:00Z',
  permissions: { can_delete: false, can_hide: false, can_unhide: false },
  ...over,
})

/** A fake server. `reports` answers GET /api/reports/12/ in order (the last reply repeats). */
function backend(reports: unknown[], extra: Handler, user: unknown = USER) {
  let n = 0
  return mockFetch((url, init) => {
    const custom = extra(url, init)
    if (custom) return custom
    if (url === '/api/reports/12/comments/' && !init?.method) return { status: 200, body: page([]) }
    if (url === '/api/auth/refresh/') return user ? { status: 200, body: { access: 'tok' } } : { status: 401 }
    if (url === '/api/auth/me/') return { status: 200, body: user }
    if (url === '/api/categories/') return { status: 200, body: CATEGORIES }
    if (url === '/api/reports/12/') return { status: 200, body: reports[Math.min(n++, reports.length - 1)] }
    throw new Error(`Unexpected request ${init?.method ?? 'GET'} ${url}`)
  })
}

const none: Handler = () => undefined

describe('Voting', () => {
  it('lets someone say the problem is still there, with a photo, then shows the refreshed counts', async () => {
    const after = detail({
      reporter: OTHER,
      vote_counts: { ...COUNTS, STILL_EXISTS: 1 },
      community: community({ my_vote: vote('STILL_EXISTS') }),
    })
    const calls = backend([detail({ reporter: OTHER, community: community() }), after], (url, init) => {
      if (url === '/api/reports/12/vote/' && init?.method === 'PUT') return { status: 200, body: vote('STILL_EXISTS') }
      if (url === '/api/reports/12/evidence/') return { status: 200, body: page([]) }
    })
    const user = userEvent.setup()
    renderApp('/reports/12')
    const save = await screen.findByRole('button', { name: 'Save my answer' })
    expect(save).toBeDisabled() // nothing chosen yet
    await user.click(screen.getByRole('radio', { name: /Still exists/ }))
    const voteSection = screen.getByRole('region', { name: 'Is this still a problem?' })
    await user.upload(
      voteSection.querySelector('input[type=file]') as HTMLInputElement,
      new File(['x'], 'proof.jpg', { type: 'image/jpeg' }),
    )
    await user.click(screen.getByRole('button', { name: 'Save my answer' }))

    expect(await screen.findByRole('button', { name: 'Update my answer' })).toBeInTheDocument()
    const put = calls.find((c) => c.url === '/api/reports/12/vote/')!
    const form = put.init!.body as FormData
    expect(form.get('kind')).toBe('STILL_EXISTS')
    expect((form.getAll('images')[0] as File).name).toBe('proof.jpg')
    expect(screen.getByText('1 person has given evidence. Moderators use it to decide.')).toBeInTheDocument()
  })

  it('warns that changing the answer removes earlier photos, and can withdraw the vote', async () => {
    const mine = vote('STILL_EXISTS', [{ id: 9, url: 'http://localhost/media/p.jpg', position: 0 }])
    const withVote = detail({
      reporter: OTHER,
      vote_counts: { ...COUNTS, STILL_EXISTS: 1 },
      community: community({ my_vote: mine }),
    })
    const calls = backend([withVote, detail({ reporter: OTHER, community: community() })], (url, init) => {
      if (url === '/api/reports/12/vote/' && init?.method === 'DELETE') return { status: 204 }
      if (url === '/api/reports/12/evidence/') return { status: 200, body: page([mine]) }
    })
    const user = userEvent.setup()
    renderApp('/reports/12')
    await screen.findByRole('button', { name: 'Update my answer' })
    expect(screen.queryByText(/removes your earlier proof photos/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /Already fixed/ }))
    expect(screen.getByText(/Changing your answer removes your earlier proof photos/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Withdraw my answer' }))
    expect(await screen.findByRole('button', { name: 'Save my answer' })).toBeInTheDocument()
    expect(calls.some((c) => c.url === '/api/reports/12/vote/' && c.init?.method === 'DELETE')).toBe(true)
  })

  it('shows the reporter why they cannot vote on their own report', async () => {
    backend([detail({ community: community({ can_vote: false, can_follow: true }) })], none)
    renderApp('/reports/12')
    expect(await screen.findByText('You cannot verify your own report.')).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
  })

  it('asks anonymous visitors to log in, and shows the counts read-only', async () => {
    backend(
      [
        detail({
          reporter: OTHER,
          vote_counts: { ...COUNTS, ALREADY_FIXED: 2 },
          community: community({ can_vote: false, can_comment: false, can_follow: false }),
        }),
      ],
      (url) => {
        if (url === '/api/reports/12/evidence/') return { status: 200, body: page([]) }
      },
      null,
    )
    renderApp('/reports/12')
    expect(await screen.findByText('to say whether this problem is still there.')).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Votes so far' })
    expect(within(list).getByText('Already fixed').nextSibling).toHaveTextContent('2')
    expect(screen.queryByRole('button', { name: /Follow/ })).not.toBeInTheDocument()
  })

  it('says voting is closed on a rejected report', async () => {
    backend(
      [detail({ status: 'REJECTED', reporter: OTHER, community: community({ can_vote: false, can_comment: false }) })],
      none,
    )
    renderApp('/reports/12')
    expect(await screen.findByText('Voting is closed because this report was rejected.')).toBeInTheDocument()
    expect(screen.getByText('Comments are closed because this report was rejected.')).toBeInTheDocument()
  })

  it('lists photo evidence from other people', async () => {
    const other = {
      ...vote('STILL_EXISTS', [{ id: 9, url: 'http://localhost/media/p.jpg', position: 0 }]),
      user: OTHER,
    }
    backend(
      [detail({ reporter: OTHER, vote_counts: { ...COUNTS, STILL_EXISTS: 1 }, community: community() })],
      (url) => {
        if (url === '/api/reports/12/evidence/') return { status: 200, body: page([other]) }
      },
    )
    renderApp('/reports/12')
    const section = await screen.findByRole('region', { name: 'Photo evidence' })
    expect(within(section).getByText('Ravi')).toBeInTheDocument()
    expect(within(section).getByRole('link')).toHaveAttribute('href', 'http://localhost/media/p.jpg')
  })
})

describe('Comments', () => {
  it('posts a new comment and refreshes the count and follow state', async () => {
    let posted = false
    const calls = backend(
      [
        detail({ reporter: OTHER, community: community() }),
        detail({
          reporter: OTHER,
          comments_count: 1,
          community: community({ is_following: true, followers_count: 2 }),
        }),
      ],
      (url, init) => {
        if (url === '/api/reports/12/comments/' && init?.method === 'POST') {
          posted = true
          return { status: 201, body: comment({ author: { id: 1, display_name: 'Asha' }, body: 'Still bad today.' }) }
        }
        if (url === '/api/reports/12/comments/')
          return {
            status: 200,
            body: page(posted ? [comment({ body: 'Still bad today.' })] : []),
          }
      },
    )
    const user = userEvent.setup()
    renderApp('/reports/12')
    await screen.findByLabelText('Add a comment')
    expect(screen.getByText('No comments yet.')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Add a comment'), 'Still bad today.')
    expect(screen.getByText('16/1000')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Post comment' }))

    expect(await screen.findByText('Still bad today.')).toBeInTheDocument()
    expect(screen.getByLabelText('Add a comment')).toHaveValue('')
    expect(screen.getByRole('heading', { name: /Comments \(1\)/ })).toBeInTheDocument()
    const post = calls.find((c) => c.url === '/api/reports/12/comments/' && c.init?.method === 'POST')!
    expect((post.init!.body as FormData).get('body')).toBe('Still bad today.')
    expect(screen.getByRole('button', { name: /Following/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('does not let an empty comment be posted', async () => {
    backend([detail({ reporter: OTHER, community: community() })], none)
    const user = userEvent.setup()
    renderApp('/reports/12')
    const post = await screen.findByRole('button', { name: 'Post comment' })
    expect(post).toBeDisabled()
    await user.type(screen.getByLabelText('Add a comment'), '   ')
    expect(post).toBeDisabled()
  })

  it('lets the author delete their own comment after confirming', async () => {
    let deleted = false
    const mine = comment({
      author: { id: 1, display_name: 'Asha' },
      permissions: { can_delete: true, can_hide: false, can_unhide: false },
    })
    const calls = backend(
      [
        detail({ reporter: OTHER, comments_count: 1, community: community() }),
        detail({ reporter: OTHER, community: community() }),
      ],
      (url, init) => {
        if (url === '/api/comments/31/' && init?.method === 'DELETE') {
          deleted = true
          return { status: 204 }
        }
        if (url === '/api/reports/12/comments/') return { status: 200, body: page(deleted ? [] : [mine]) }
      },
    )
    const user = userEvent.setup()
    renderApp('/reports/12')
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    expect(calls.some((c) => c.init?.method === 'DELETE')).toBe(false) // asked first
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    await waitFor(() => expect(screen.queryByText('I saw this too.')).not.toBeInTheDocument())
    expect(calls.some((c) => c.url === '/api/comments/31/' && c.init?.method === 'DELETE')).toBe(true)
  })

  it('shows citizens a placeholder for a hidden comment, with no text', async () => {
    const hidden = comment({ is_hidden: true, body: '' })
    backend([detail({ reporter: OTHER, comments_count: 1, community: community() })], (url) => {
      if (url === '/api/reports/12/comments/') return { status: 200, body: page([hidden]) }
    })
    renderApp('/reports/12')
    expect(await screen.findByText('This comment was hidden by a moderator.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Hide' })).not.toBeInTheDocument()
  })

  it('lets a moderator hide a comment and see who hid it', async () => {
    let wasHidden = false
    const moderator = { ...USER, id: 3, role: 'moderator' as const }
    const visible = comment({ permissions: { can_delete: false, can_hide: true, can_unhide: false } })
    const hidden = comment({
      is_hidden: true,
      hidden_by: { id: 3, display_name: 'Asha' },
      hidden_at: '2026-12-28T11:00:00Z',
      permissions: { can_delete: false, can_hide: false, can_unhide: true },
    })
    const calls = backend(
      [
        detail({ reporter: OTHER, comments_count: 1, community: community() }),
        detail({ reporter: OTHER, comments_count: 0, community: community() }),
      ],
      (url, init) => {
        if (url === '/api/comments/31/hide/' && init?.method === 'POST') {
          wasHidden = true
          return { status: 200, body: hidden }
        }
        if (url === '/api/reports/12/comments/') return { status: 200, body: page([wasHidden ? hidden : visible]) }
      },
      moderator,
    )
    const user = userEvent.setup()
    renderApp('/reports/12')
    await user.click(await screen.findByRole('button', { name: 'Hide' }))
    expect(await screen.findByText(/Hidden by Asha/)).toBeInTheDocument()
    expect(screen.getByText('I saw this too.')).toBeInTheDocument() // staff still read it
    expect(screen.getByRole('button', { name: 'Unhide' })).toBeInTheDocument()
    expect(calls.some((c) => c.url === '/api/comments/31/hide/')).toBe(true)
  })

  it('shows a login link instead of the form to anonymous visitors', async () => {
    const calls = backend(
      [detail({ reporter: OTHER, community: community({ can_vote: false, can_comment: false, can_follow: false }) })],
      none,
      null,
    )
    renderApp('/reports/12')
    expect(await screen.findByText('to join the discussion.')).toBeInTheDocument()
    expect(calls.some((c) => c.url.includes('/comments/'))).toBe(false) // nothing visible to ask for
    expect(screen.queryByLabelText('Add a comment')).not.toBeInTheDocument()
  })
})

describe('Following', () => {
  it('toggles following and shows the followers count', async () => {
    const calls = backend([detail({ reporter: OTHER, community: community() })], (url, init) => {
      if (url === '/api/reports/12/follow/' && init?.method === 'PUT')
        return { status: 200, body: { is_following: true, followers_count: 2 } }
      if (url === '/api/reports/12/follow/' && init?.method === 'DELETE')
        return { status: 200, body: { is_following: false, followers_count: 1 } }
    })
    const user = userEvent.setup()
    renderApp('/reports/12')
    const button = await screen.findByRole('button', { name: /^Follow/ })
    expect(button).toHaveAttribute('aria-pressed', 'false')
    await user.click(button)
    expect(await screen.findByRole('button', { name: 'Following (2)' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Following (2)' }))
    expect(await screen.findByRole('button', { name: 'Follow (1)' })).toBeInTheDocument()
    expect(calls.filter((c) => c.url === '/api/reports/12/follow/')).toHaveLength(2)
  })
})

describe('Lists', () => {
  function listBackend(user: unknown) {
    return mockFetch((url) => {
      if (url === '/api/auth/refresh/') return user ? { status: 200, body: { access: 'tok' } } : { status: 401 }
      if (url === '/api/auth/me/') return { status: 200, body: user }
      if (url === '/api/categories/') return { status: 200, body: CATEGORIES }
      if (url.startsWith('/api/reports/'))
        return {
          status: 200,
          body: page([summary({ vote_counts: { ...COUNTS, STILL_EXISTS: 2 }, comments_count: 1 })]),
        }
      throw new Error(`Unexpected request ${url}`)
    })
  }

  it('shows vote and comment counts on the cards', async () => {
    listBackend(USER)
    renderApp('/reports')
    expect(await screen.findByText('2 votes')).toBeInTheDocument()
    expect(screen.getByText('1 comment')).toBeInTheDocument()
  })

  it('offers a Following filter to logged-in people and puts it in the address and the request', async () => {
    const calls = listBackend(USER)
    const user = userEvent.setup()
    renderApp('/reports')
    await user.click(await screen.findByRole('checkbox', { name: 'Following' }))
    await waitFor(() => expect(calls.some((c) => c.url.includes('following=true'))).toBe(true))
    expect(window.location.search).toContain('following=true')
  })

  it('hides the Following filter from anonymous visitors', async () => {
    listBackend(null)
    renderApp('/reports')
    await screen.findByText('2 votes')
    expect(screen.queryByRole('checkbox', { name: 'Following' })).not.toBeInTheDocument()
  })
})
