import type { ReactNode } from 'react'
import { formatarVariacao } from '../../utils/formatters'
import { NumeroAnimado } from './NumeroAnimado'

/** Cartão do padrão V26 (sem sombra; contorno completo). */
export function Painel({ titulo, acao, children, className }: { titulo?: string; acao?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`cartao min-w-0 ${className ?? ''}`}>
      {titulo && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="cartao-titulo !mb-0">{titulo}</h2>
          {acao}
        </div>
      )}
      {children}
    </section>
  )
}

type Formatador = (n: number) => string

/** Indicador clicável é botão; sem ação é só um bloco (nada de botão desabilitado). */
function Caixa({ onClick, className, children }: { onClick?: () => void; className: string; children: ReactNode }) {
  return onClick ? (
    <button type="button" onClick={onClick} className={`${className} cursor-pointer hover:bg-white/5`}>
      {children}
    </button>
  ) : (
    <div className={className}>{children}</div>
  )
}
const variacaoPior = (positivo: boolean) => (positivo ? 'var(--cor-piora)' : 'var(--sucesso)')

/** Número-herói — UM por tela (o indicador mais importante), contando até o valor. */
export function NumeroHero({
  titulo,
  valor,
  formatar,
  contexto,
  variacao,
  onClick,
}: {
  titulo: string
  valor: number
  formatar: Formatador
  contexto?: string
  variacao?: { texto: string; positivo: boolean }
  onClick?: () => void
}) {
  return (
    <Caixa onClick={onClick} className="indicador w-full text-left">
      <span className="indicador-rotulo">{titulo}</span>
      <NumeroAnimado valor={valor} formatar={formatar} className="font-[family-name:var(--font-titulo)] text-4xl leading-tight font-extrabold sm:text-5xl" />
      {(contexto || variacao) && (
        <span className="text-xs" style={{ color: 'var(--texto-apagado)' }}>
          {variacao && (
            <span className="numeros-tabulares font-semibold" style={{ color: variacaoPior(variacao.positivo) }}>
              {variacao.texto}{' '}
            </span>
          )}
          {contexto}
        </span>
      )}
    </Caixa>
  )
}

/** Indicador (V26). `valor` numérico + `formatar` conta até o valor; texto
 * ("Não informado") aparece como veio. Situação = contorno completo. */
export function KpiCard({
  titulo,
  valor,
  formatar,
  valorAnterior,
  formatoVariacao = 'moeda',
  onClick,
  destaque,
}: {
  titulo: string
  valor: number | string
  formatar?: Formatador
  valorAnterior?: { atual: number; anterior: number }
  formatoVariacao?: 'moeda' | 'percentual' | 'numero'
  onClick?: () => void
  destaque?: 'normal' | 'atencao' | 'critico'
}) {
  const variacao = valorAnterior ? formatarVariacao(valorAnterior.atual, valorAnterior.anterior) : null
  const situacao = destaque === 'critico' ? 'cartao-erro' : destaque === 'atencao' ? 'cartao-alerta' : ''
  return (
    <Caixa onClick={onClick} className={`indicador h-full w-full text-left ${situacao}`}>
      <span className="indicador-rotulo">{titulo}</span>
      <span className="indicador-valor">{typeof valor === 'number' && formatar ? <NumeroAnimado valor={valor} formatar={formatar} /> : valor}</span>
      {variacao && formatoVariacao === 'moeda' && (
        <span className="indicador-detalhe numeros-tabulares" style={{ color: variacaoPior(variacao.positivo) }}>
          {variacao.texto} vs. semana anterior
        </span>
      )}
    </Caixa>
  )
}
