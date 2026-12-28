import {
  Construction,
  Droplets,
  Ellipsis,
  Lightbulb,
  MapPin,
  Trash2,
  TriangleAlert,
  Waves,
  type LucideIcon,
} from 'lucide-react'

// The API sends an icon NAME. Unknown names fall back to a pin, so a new category never breaks the page.
const ICONS: Record<string, LucideIcon> = {
  construction: Construction,
  'trash-2': Trash2,
  droplets: Droplets,
  lightbulb: Lightbulb,
  'triangle-alert': TriangleAlert,
  waves: Waves,
  ellipsis: Ellipsis,
}

export function CategoryIcon({ name, size = 16, className }: { name: string; size?: number; className?: string }) {
  const Icon = ICONS[name] ?? MapPin
  return <Icon aria-hidden="true" size={size} className={className} />
}
