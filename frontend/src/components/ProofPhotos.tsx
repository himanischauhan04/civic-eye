import type { ProofImage } from '../types'

/** Small thumbnails of proof photos. Each opens the full photo in a new tab. */
export function ProofPhotos({ images, label }: { images: ProofImage[]; label: string }) {
  if (images.length === 0) return null
  return (
    <ul className="mt-2 flex flex-wrap gap-2" aria-label={label}>
      {images.map((image, index) => (
        <li key={image.id}>
          <a
            href={image.url}
            target="_blank"
            rel="noreferrer"
            className="block size-20 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 focus-visible:outline-2 focus-visible:outline-civic-400"
          >
            <img
              src={image.url}
              alt={`${label}, photo ${index + 1} (opens full size)`}
              className="size-full object-cover"
            />
          </a>
        </li>
      ))}
    </ul>
  )
}
