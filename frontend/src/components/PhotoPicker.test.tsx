import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { PhotoPicker } from './PhotoPicker'

function Harness() {
  const [files, setFiles] = useState<File[]>([])
  return <PhotoPicker files={files} onChange={setFiles} />
}

const jpg = (name: string, size = 100) => new File([new Uint8Array(size)], name, { type: 'image/jpeg' })

describe('PhotoPicker', () => {
  it('shows a preview with a remove button for each chosen photo', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.upload(screen.getByLabelText(/add photos/i), [jpg('a.jpg'), jpg('b.jpg')])
    expect(screen.getByAltText('Preview of a.jpg')).toBeInTheDocument()
    expect(screen.getByAltText('Preview of b.jpg')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove photo a.jpg' }))
    expect(screen.queryByAltText('Preview of a.jpg')).not.toBeInTheDocument()
    expect(screen.getByAltText('Preview of b.jpg')).toBeInTheDocument()
  })

  it('accepts at most 5 photos', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const many = Array.from({ length: 7 }, (_, i) => jpg(`p${i}.jpg`))
    await user.upload(screen.getByLabelText(/add photos/i), many)
    expect(screen.getAllByRole('img')).toHaveLength(5)
    expect(screen.getByRole('alert')).toHaveTextContent('You can add up to 5 photos.')
    expect(screen.queryByLabelText(/add photos/i)).not.toBeInTheDocument() // the add button disappears when full
  })

  it('rejects other file types and oversized files', async () => {
    const user = userEvent.setup({ applyAccept: false })
    render(<Harness />)
    const gif = new File([new Uint8Array(10)], 'anim.gif', { type: 'image/gif' })
    await user.upload(screen.getByLabelText(/add photos/i), [gif, jpg('huge.jpg', 5 * 1024 * 1024 + 1)])
    expect(screen.queryAllByRole('img')).toHaveLength(0)
    const text = screen.getByRole('alert').textContent
    expect(text).toContain('anim.gif: only JPEG, PNG or WebP')
    expect(text).toContain('huge.jpg: the photo is larger than 5 MB')
  })
})
