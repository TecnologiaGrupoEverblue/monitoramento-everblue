import { AlertTriangle, RefreshCw } from 'lucide-react'

/**
 * Estado de carga único (Padrão Visual V26):
 *   carregando = esqueleto no formato do conteúdo (a mensagem fica só para o
 *                leitor de tela; nada de spinner de página nem "três pontinhos");
 *   erro       = aviso com o que fazer e "Tentar novamente" — nunca lista vazia.
 */
export type FormaEsqueleto = 'tela' | 'lista' | 'painel' | 'cartoes' | 'linha'

function Blocos({ forma, linhas }: { forma: FormaEsqueleto; linhas: number }) {
  const b = (classe: string, chave?: number) => <span key={chave} className={`esqueleto block ${classe}`} />
  switch (forma) {
    case 'tela':
      return (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            {b('h-7 w-72 max-w-full')}
            {b('h-4 w-96 max-w-full')}
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{Array.from({ length: 4 }, (_, i) => b('h-[86px]', i))}</div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {b('h-72')}
            {b('h-72')}
          </div>
        </div>
      )
    case 'cartoes':
      return <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: linhas }, (_, i) => b('h-28', i))}</div>
    case 'painel':
      return (
        <div className="flex flex-col gap-2">
          {b('h-5 w-48')}
          {Array.from({ length: linhas }, (_, i) => b(i === linhas - 1 ? 'h-4 w-2/3' : 'h-4 w-full', i))}
        </div>
      )
    case 'linha':
      return b('h-5 w-40')
    default:
      return (
        <div className="flex flex-col gap-2">
          {b('h-10 w-full')}
          {Array.from({ length: linhas }, (_, i) => b('h-12 w-full', i))}
        </div>
      )
  }
}

export function Carregando({ texto = 'Carregando…', forma = 'lista', linhas = 6, className = '' }: { texto?: string; forma?: FormaEsqueleto; linhas?: number; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={className}>
      <span className="sr-only">{texto}</span>
      <div aria-hidden="true">
        <Blocos forma={forma} linhas={linhas} />
      </div>
    </div>
  )
}

export function ErroCarga({ erro, aoTentarDeNovo, titulo = 'Não foi possível carregar estes dados.' }: { erro: unknown; aoTentarDeNovo?: () => void; titulo?: string }) {
  const detalhe = erro instanceof Error ? erro.message : null
  return (
    <div className="aviso aviso-erro my-2" role="alert">
      <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="font-semibold">{titulo}</p>
        {detalhe && <p>{detalhe}</p>}
        <p className="text-xs">Tente novamente em instantes. Se continuar, avise o suporte: suporte@grupoeverblue.com.br.</p>
        {aoTentarDeNovo && (
          <button type="button" onClick={aoTentarDeNovo} className="botao botao-secundario self-start">
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Tentar novamente
          </button>
        )}
      </div>
    </div>
  )
}
