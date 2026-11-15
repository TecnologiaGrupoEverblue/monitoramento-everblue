import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'

/**
 * Lista que se adapta à tela: tabela a partir de 768 px e cartões no celular
 * (cada linha vira um cartão com rótulo e valor). Colunas secundárias podem
 * sair da tabela em telas médias (`ocultar`) e continuam nos cartões.
 */
export interface Coluna<T> {
  chave: string
  titulo: string
  render: (linha: T) => ReactNode
  alinhar?: 'left' | 'right'
  /** Some da TABELA abaixo deste tamanho (fica no cartão do celular). */
  ocultar?: 'lg' | 'xl' | '2xl'
  /** Título do cartão no celular (uma coluna só). */
  principal?: boolean
  /** Botões e controles: no cartão, vão para o rodapé, sem rótulo. */
  acao?: boolean
  /** Classe extra da célula (largura máxima, quebra etc.). */
  classe?: string
}

const OCULTAR: Record<NonNullable<Coluna<unknown>['ocultar']>, string> = {
  lg: 'hidden lg:table-cell',
  xl: 'hidden xl:table-cell',
  '2xl': 'hidden 2xl:table-cell',
}

export function TabelaResponsiva<T>({
  linhas,
  colunas,
  chave,
  aoClicar,
  estiloLinha,
  vazio = 'Nada para mostrar neste recorte.',
  rotulo,
}: {
  linhas: T[]
  colunas: Coluna<T>[]
  chave: (linha: T) => string
  aoClicar?: (linha: T) => void
  estiloLinha?: (linha: T) => CSSProperties | undefined
  vazio?: string
  /** Nome da lista para leitores de tela. */
  rotulo: string
}) {
  // Quando a tabela não cabe e rola para o lado, a área de rolagem entra na
  // ordem do Tab (quem usa teclado também precisa rolar) — só nesse caso.
  const caixa = useRef<HTMLDivElement>(null)
  const [rola, setRola] = useState(false)
  useLayoutEffect(() => {
    const el = caixa.current
    if (!el) return
    const medir = () => setRola(el.scrollWidth > el.clientWidth + 1)
    medir()
    const obs = new ResizeObserver(medir)
    obs.observe(el)
    return () => obs.disconnect()
  }, [linhas.length])

  if (linhas.length === 0) return <p className="py-10 text-center text-sm" style={{ color: 'var(--cor-texto-secundario)' }}>{vazio}</p>

  const teclado = (linha: T) => (e: KeyboardEvent) => {
    if (!aoClicar || e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      aoClicar(linha)
    }
  }
  // Clique num controle dentro da linha (campo, botão, link) é do controle,
  // não abre a linha — mesmo que a coluna não esteja marcada como `acao`.
  const clique = (linha: T) => (e: MouseEvent) => {
    if (!aoClicar) return
    const alvo = e.target as HTMLElement
    const controle = alvo.closest('input, textarea, select, button, a, label, [role="button"]')
    if (controle && controle !== e.currentTarget && (e.currentTarget as HTMLElement).contains(controle)) return
    aoClicar(linha)
  }
  const principal = colunas.find((c) => c.principal) ?? colunas[0]
  const demais = colunas.filter((c) => c !== principal && !c.acao)
  const acoes = colunas.filter((c) => c.acao)

  return (
    <>
      {/* Tabela: 768 px ou mais */}
      <div
        ref={caixa}
        className="tabela-caixa hidden md:block"
        {...(rola ? { tabIndex: 0, role: 'region', 'aria-label': `${rotulo} (role para o lado)` } : {})}
      >
        <table className="tabela" aria-label={rotulo}>
          <thead>
            <tr>
              {colunas.map((c) => (
                <th key={c.chave} scope="col" className={`align-bottom ${c.alinhar === 'right' ? 'text-right' : 'text-left'} ${c.ocultar ? OCULTAR[c.ocultar] : ''}`}>
                  {c.acao ? <span className="sr-only">{c.titulo}</span> : c.titulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr
                key={chave(l)}
                className={`align-top ${aoClicar ? 'cursor-pointer hover:bg-white/5 focus-visible:bg-white/5' : ''}`}
                style={estiloLinha?.(l)}
                onClick={aoClicar ? clique(l) : undefined}
                onKeyDown={teclado(l)}
                tabIndex={aoClicar ? 0 : undefined}
              >
                {colunas.map((c) => (
                  <td
                    key={c.chave}
                    className={`${c.alinhar === 'right' ? 'numero' : 'text-left'} ${c.ocultar ? OCULTAR[c.ocultar] : ''} ${c.classe ?? ''}`}
                    onClick={c.acao ? (e) => e.stopPropagation() : undefined}
                  >
                    {c.render(l)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cartões: celular */}
      <ul className="flex flex-col gap-2 md:hidden" aria-label={rotulo}>
        {linhas.map((l) => (
          <li
            key={chave(l)}
            className={`cartao ${aoClicar ? 'cursor-pointer active:bg-white/5' : ''}`}
            style={estiloLinha?.(l)}
            onClick={aoClicar ? clique(l) : undefined}
            onKeyDown={teclado(l)}
            tabIndex={aoClicar ? 0 : undefined}
          >
            <div className="text-sm font-semibold break-words" style={{ color: 'var(--cor-primaria)' }}>
              {principal.render(l)}
            </div>
            {demais.length > 0 && (
              <dl className="mt-2 flex flex-col text-[13px]">
                {demais.map((c) => (
                  <div key={c.chave} className="flex min-w-0 items-start justify-between gap-3 border-t py-1.5 first:border-t-0" style={{ borderColor: 'var(--linha)' }}>
                    <dt className="shrink-0 text-xs" style={{ color: 'var(--texto-apagado)' }}>
                      {c.titulo}
                    </dt>
                    <dd className="min-w-0 break-words text-right" style={{ color: 'var(--texto-suave)' }}>
                      {c.render(l)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {acoes.length > 0 && (
              <div className="mt-2 flex flex-wrap justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                {acoes.map((c) => (
                  <span key={c.chave}>{c.render(l)}</span>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
