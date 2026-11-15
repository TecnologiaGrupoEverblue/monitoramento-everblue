import { useEffect, useRef, useState } from 'react'

const DURACAO_MS = 1600
const desacelerar = (t: number) => 1 - Math.pow(1 - t, 3)
const semMovimento = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * Número que conta até o valor real (Padrão Visual V26): 1,6 s com
 * desaceleração; de 100 para cima começa em 86% do valor. Algarismos de mesma
 * largura; o valor final fica sempre disponível ao leitor de tela; sem
 * animação quando a pessoa pediu "reduzir movimento".
 */
export function NumeroAnimado({ valor, formatar, className = '' }: { valor: number; formatar: (n: number) => string; className?: string }) {
  const [exibido, setExibido] = useState(() => (semMovimento() ? valor : Math.abs(valor) >= 100 ? valor * 0.86 : 0))
  const quadro = useRef<number | null>(null)
  const atual = useRef(exibido)

  useEffect(() => {
    if (semMovimento()) return
    const inicio = Math.abs(valor) >= 100 && atual.current === 0 ? valor * 0.86 : atual.current
    const t0 = performance.now()
    const passo = (agora: number) => {
      const t = Math.min(1, (agora - t0) / DURACAO_MS)
      const v = t >= 1 ? valor : inicio + (valor - inicio) * desacelerar(t)
      atual.current = v
      setExibido(v)
      if (t < 1) quadro.current = requestAnimationFrame(passo)
    }
    quadro.current = requestAnimationFrame(passo)
    return () => {
      if (quadro.current !== null) cancelAnimationFrame(quadro.current)
    }
  }, [valor])

  const inteiro = Number.isInteger(valor)
  const mostrado = semMovimento() ? valor : exibido
  return (
    <span className={`numeros-tabulares ${className}`}>
      <span aria-hidden="true">{formatar(inteiro ? Math.round(mostrado) : mostrado)}</span>
      <span className="sr-only">{formatar(valor)}</span>
    </span>
  )
}
