import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { NumeroAnimado } from './NumeroAnimado'

const moeda = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

describe('NumeroAnimado (padrão V26)', () => {
  it('leitor de tela recebe sempre o valor final; a animação parte de 86% para valores ≥ 100', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    vi.stubGlobal('requestAnimationFrame', () => 1)
    const { container } = render(<NumeroAnimado valor={1000} formatar={moeda} />)
    expect(container.querySelector('.sr-only')!.textContent).toBe(moeda(1000))
    expect(container.querySelector('[aria-hidden="true"]')!.textContent).toBe(moeda(860))
    vi.unstubAllGlobals()
  })

  it('com "reduzir movimento" mostra o valor final direto', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const { container } = render(<NumeroAnimado valor={25} formatar={String} />)
    expect(container.querySelector('[aria-hidden="true"]')!.textContent).toBe('25')
    vi.unstubAllGlobals()
  })
})
