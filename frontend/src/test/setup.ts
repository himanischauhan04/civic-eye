import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// jsdom has no object URLs (used for photo previews).
URL.createObjectURL = vi.fn(() => 'blob:preview')
URL.revokeObjectURL = vi.fn()

afterEach(() => cleanup())

// jsdom has no ResizeObserver (Recharts' ResponsiveContainer needs one).
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
