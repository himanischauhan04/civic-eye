import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApiState } from '../lib/api'
import { CATEGORIES, detail, mockFetch, page, USER } from '../test/helpers'
import { resetMap } from '../test/mockLeaflet'
import { renderApp } from '../test/renderApp'

vi.mock('react-leaflet', async () => (await import('../test/mockLeaflet')).reactLeafletMock)

beforeEach(() => {
  resetMap()
  resetApiState()
  document.cookie = 'csrftoken=test-csrf; path=/'
})
afterEach(() => vi.unstubAllGlobals())

const OWNER = { can_edit: true, can_delete: true, can_change_status: false, allowed_next_statuses: [] }
type Reply = { status: number; body?: unknown }

const photo = (id: number) => ({ id, url: `http://localhost/media/p${id}.jpg`, position: id - 1 })
const withPhotos = (count: number) =>
  detail({ permissions: OWNER, images: Array.from({ length: count }, (_, i) => photo(i + 1)) })

function backend(report: unknown, extra: (url: string, init?: RequestInit) => Reply | undefined = () => undefined) {
  return mockFetch((url, init) => {
    const custom = extra(url, init)
    if (custom) return custom
    if (url === '/api/auth/refresh/') return { status: 200, body: { access: 'tok' } }
    if (url === '/api/auth/me/') return { status: 200, body: USER }
    if (url === '/api/categories/') return { status: 200, body: CATEGORIES }
    if (url === '/api/reports/12/') return { status: 200, body: report }
    if (url.startsWith('/api/reports/')) return { status: 200, body: page([]) }
    throw new Error(`Unexpected request ${url}`)
  })
}

async function openEditor(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /edit/i }))
  return screen.findByRole('region', { name: 'Photos' })
}

const jpeg = (name = 'new.jpg', size = 1000) => new File([new Uint8Array(size)], name, { type: 'image/jpeg' })
const posts = (calls: { url: string; init?: RequestInit }[]) =>
  calls.filter((c) => c.init?.method === 'POST' && c.url === '/api/reports/12/images/')
const deletes = (calls: { url: string; init?: RequestInit }[]) => calls.filter((c) => c.init?.method === 'DELETE')

describe('Photos while editing a report', () => {
  it('shows the photo manager only while editing', async () => {
    backend(withPhotos(2))
    renderApp('/reports/12')
    const user = userEvent.setup()
    await screen.findByRole('button', { name: /edit/i })
    expect(screen.queryByRole('region', { name: 'Photos' })).not.toBeInTheDocument()
    const manager = await openEditor(user)
    expect(within(manager).getByText(/2 of 5 photos/)).toBeInTheDocument()
    expect(within(manager).getByAltText('Photo 1')).toHaveAttribute('src', 'http://localhost/media/p1.jpg')
    expect(within(manager).getByRole('button', { name: 'Remove photo 2' })).toBeEnabled()
  })

  it('removes a photo after a confirmation, and updates from the server answer', async () => {
    const calls = backend(withPhotos(2), (url, init) =>
      url === '/api/reports/12/images/1/' && init?.method === 'DELETE'
        ? { status: 200, body: detail({ permissions: OWNER, images: [photo(2)] }) }
        : undefined,
    )
    renderApp('/reports/12')
    const user = userEvent.setup()
    const manager = await openEditor(user)
    await user.click(within(manager).getByRole('button', { name: 'Remove photo 1' }))
    expect(deletes(calls)).toHaveLength(0) // one click only asks
    await user.click(within(manager).getByRole('button', { name: 'Yes, remove' }))
    expect(await within(manager).findByText('Photo removed.')).toBeInTheDocument()
    expect(within(manager).getByText(/1 of 5 photos/)).toBeInTheDocument()
    expect(within(manager).queryByAltText('Photo 2')).not.toBeInTheDocument()
    expect(deletes(calls)).toHaveLength(1)
    expect(new Headers(deletes(calls)[0].init?.headers).get('X-CSRFToken')).toBeNull() // plain DELETE with the access token
  })

  it('does nothing when you choose Keep', async () => {
    const calls = backend(withPhotos(2))
    renderApp('/reports/12')
    const user = userEvent.setup()
    const manager = await openEditor(user)
    await user.click(within(manager).getByRole('button', { name: 'Remove photo 1' }))
    await user.click(within(manager).getByRole('button', { name: 'Keep' }))
    expect(deletes(calls)).toHaveLength(0)
    expect(within(manager).getByRole('button', { name: 'Remove photo 1' })).toBeInTheDocument()
  })

  it('does not let you remove the last photo', async () => {
    backend(withPhotos(1))
    renderApp('/reports/12')
    const user = userEvent.setup()
    const manager = await openEditor(user)
    const remove = within(manager).getByRole('button', { name: 'Remove photo 1' })
    expect(remove).toBeDisabled()
    expect(remove).toHaveAttribute('title', expect.stringMatching(/at least one photo/i))
  })

  it('uploads chosen photos at once and shows the new list', async () => {
    const calls = backend(withPhotos(2), (url, init) =>
      url === '/api/reports/12/images/' && init?.method === 'POST'
        ? { status: 201, body: detail({ permissions: OWNER, images: [photo(1), photo(2), photo(3)] }) }
        : undefined,
    )
    renderApp('/reports/12')
    const user = userEvent.setup()
    const manager = await openEditor(user)
    expect(within(manager).getByText(/Add photos \(3 more allowed\)/)).toBeInTheDocument()
    await user.upload(within(manager).getByLabelText(/add photos/i), jpeg('roadside.jpg'))

    expect(await within(manager).findByText('Photo added.')).toBeInTheDocument()
    expect(within(manager).getByText(/3 of 5 photos/)).toBeInTheDocument()
    expect(within(manager).getByAltText('Photo 3')).toBeInTheDocument()
    const body = posts(calls)[0].init!.body as FormData
    expect(body).toBeInstanceOf(FormData)
    expect(body.getAll('images').map((f) => (f as File).name)).toEqual(['roadside.jpg'])
  })

  it('refuses, without sending anything, a choice that does not fit', async () => {
    const calls = backend(withPhotos(4))
    renderApp('/reports/12')
    const user = userEvent.setup()
    const manager = await openEditor(user)
    await user.upload(within(manager).getByLabelText(/add photos/i), [jpeg('a.jpg'), jpeg('b.jpg')])
    expect(await within(manager).findByRole('alert')).toHaveTextContent('You can add 1 more photo. Choose fewer.')
    expect(posts(calls)).toHaveLength(0)
  })

  it('refuses the wrong type or a file over 5 MB without sending anything', async () => {
    const calls = backend(withPhotos(2))
    renderApp('/reports/12')
    const user = userEvent.setup({ applyAccept: false })
    const manager = await openEditor(user)
    const input = within(manager).getByLabelText(/add photos/i)
    await user.upload(input, new File(['x'], 'notes.pdf', { type: 'application/pdf' }))
    expect(await within(manager).findByRole('alert')).toHaveTextContent('notes.pdf: only JPEG, PNG or WebP')
    await user.upload(input, jpeg('huge.jpg', 5 * 1024 * 1024 + 1))
    await waitFor(() =>
      expect(within(manager).getByRole('alert')).toHaveTextContent('huge.jpg: the photo is larger than 5 MB'),
    )
    expect(posts(calls)).toHaveLength(0)
  })

  it('offers no Add control when the report already has five photos', async () => {
    backend(withPhotos(5))
    renderApp('/reports/12')
    const user = userEvent.setup()
    const manager = await openEditor(user)
    expect(within(manager).queryByLabelText(/add photos/i)).not.toBeInTheDocument()
    expect(within(manager).getByText(/the most it can have/i)).toBeInTheDocument()
  })

  it('shows what the server says when it refuses', async () => {
    backend(withPhotos(2), (url, init) =>
      url === '/api/reports/12/images/' && init?.method === 'POST'
        ? { status: 400, body: { images: ['photo.jpg: this is not a valid JPEG, PNG or WebP image.'] } }
        : url === '/api/reports/12/images/2/' && init?.method === 'DELETE'
          ? {
              status: 403,
              body: {
                detail:
                  'You cannot change the photos of this report. Only the reporter can, and only while it is pending.',
              },
            }
          : undefined,
    )
    renderApp('/reports/12')
    const user = userEvent.setup()
    const manager = await openEditor(user)
    await user.upload(within(manager).getByLabelText(/add photos/i), jpeg('photo.jpg'))
    expect(await within(manager).findByRole('alert')).toHaveTextContent('not a valid JPEG, PNG or WebP image')
    await user.click(within(manager).getByRole('button', { name: 'Remove photo 2' }))
    await user.click(within(manager).getByRole('button', { name: 'Yes, remove' }))
    await waitFor(() => expect(within(manager).getByRole('alert')).toHaveTextContent(/while it is pending/))
    expect(within(manager).getByText(/2 of 5 photos/)).toBeInTheDocument() // nothing changed on screen
  })

  it('keeps what you typed in the text form when a photo changes', async () => {
    backend(withPhotos(2), (url, init) =>
      url === '/api/reports/12/images/2/' && init?.method === 'DELETE'
        ? { status: 200, body: detail({ permissions: OWNER, images: [photo(1)] }) }
        : undefined,
    )
    renderApp('/reports/12')
    const user = userEvent.setup()
    const manager = await openEditor(user)
    const title = screen.getByLabelText('Title')
    await user.clear(title)
    await user.type(title, 'Half-written title')
    await user.click(within(manager).getByRole('button', { name: 'Remove photo 2' }))
    await user.click(within(manager).getByRole('button', { name: 'Yes, remove' }))
    await within(manager).findByText('Photo removed.')
    expect(screen.getByLabelText('Title')).toHaveValue('Half-written title')
  })

  it('moves the big photo back inside the list when the one being shown is removed', async () => {
    backend(withPhotos(2), (url, init) =>
      url === '/api/reports/12/images/2/' && init?.method === 'DELETE'
        ? { status: 200, body: detail({ permissions: OWNER, images: [photo(1)] }) }
        : undefined,
    )
    renderApp('/reports/12')
    const user = userEvent.setup()
    const manager = await openEditor(user)
    await user.click(screen.getByRole('button', { name: 'Show photo 2' }))
    expect(screen.getByAltText(/Photo 2 of 2/)).toBeInTheDocument()
    await user.click(within(manager).getByRole('button', { name: 'Remove photo 2' }))
    await user.click(within(manager).getByRole('button', { name: 'Yes, remove' }))
    expect(await screen.findByAltText(/Photo 1 of 1/)).toHaveAttribute('src', 'http://localhost/media/p1.jpg')
  })
})
