import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// jsdom não mede layout nem tem ResizeObserver: um dublê que não observa nada
// (os componentes funcionam igual, só sem reagir a redimensionamento).
class ResizeObserverInerte {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverInerte as unknown as typeof ResizeObserver

afterEach(() => cleanup())
