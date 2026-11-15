import { useEffect, useRef } from 'react'

/**
 * Comportamento de diálogo acessível para sobreposições próprias (detalhe do
 * checklist, Modo de Revisão, drill-down): o foco entra no diálogo ao abrir e
 * volta a quem abriu ao fechar; Esc fecha só o diálogo do TOPO (um aberto por
 * cima do outro não fecha os dois). O elemento recebe `role="dialog"`,
 * `aria-modal` e `tabIndex={-1}` em quem usa.
 */
export function useDialogo<T extends HTMLElement>(aoFechar: () => void, { esc = true }: { esc?: boolean } = {}) {
  const ref = useRef<T>(null)
  // Em ref: quem chama costuma passar função nova a cada render, e o efeito
  // abaixo não pode rodar de novo (roubaria o foco de quem está digitando).
  const fechar = useRef(aoFechar)
  useEffect(() => {
    fechar.current = aoFechar
  }, [aoFechar])

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null
    ref.current?.focus({ preventScroll: true })
    const tecla = (e: KeyboardEvent) => {
      if (!esc || e.key !== 'Escape') return
      const abertos = document.querySelectorAll('[role="dialog"]')
      if (abertos[abertos.length - 1] === ref.current) fechar.current()
    }
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('keydown', tecla)
      if (anterior?.isConnected) anterior.focus?.({ preventScroll: true })
    }
  }, [esc])
  return ref
}
