import type { CSSProperties, ReactNode } from 'react'
import { Lock } from 'lucide-react'

const BRASAO = { '--brasao': 'url(/marca/everblue-brasao-escudo.png)' } as CSSProperties

/**
 * Estrutura da tela de entrada do Padrão Visual V26 (aprovada em 12/11/2026):
 * fundo com brilho royal em cima e embaixo, brasão branco sutil ao fundo, logo
 * COLORIDO (o único lugar onde ele aparece), título, linha de apoio, cartão e
 * rodapé. Sem links para páginas que exigem login.
 */
export function EstruturaLogin({ subtitulo, children }: { subtitulo: string; children: ReactNode }) {
  return (
    <main className="login-pagina" style={BRASAO}>
      <span className="login-brasao-fundo" aria-hidden="true" />
      <div className="login-conteudo entrada-tela">
        <header className="login-topo">
          <img src="/marca/everblue-logo-v2.png" alt="Everblue Grupo" className="login-logo" width={248} height={73} />
          <h1 className="login-titulo">Monitoramento Everblue</h1>
          <p className="login-subtitulo">{subtitulo}</p>
        </header>
        <section className="login-cartao" aria-label="Entrada">
          {children}
        </section>
      </div>
      {/* Regra 10 do padrão (texto nunca mais apagado que --texto-apagado): o
          rgba(255,255,255,.45) do CSS oficial do rodapé fica abaixo de 4,5:1. */}
      <p className="login-rodape" style={{ color: 'var(--texto-apagado)' }}>
        Transformamos crédito em oportunidades. Juntos, construímos o futuro!
      </p>
    </main>
  )
}

/** Lembrete fixo de segurança com o endereço oficial do sistema. */
export function LembreteSeguranca({ endereco }: { endereco: string | null }) {
  return (
    <p className="login-lembrete">
      <Lock aria-hidden="true" />
      <span>
        A Everblue nunca pede sua senha por e-mail, telefone ou mensagem.
        {endereco && (
          <>
            {' '}
            Confira se o endereço é <strong>{endereco}</strong>.
          </>
        )}
      </span>
    </p>
  )
}

/** Selo de ambiente de teste — só aparece fora da produção. */
export function SeloHomologacao({ visivel }: { visivel: boolean }) {
  if (!visivel) return null
  return <span className="selo selo-alerta justify-self-center">Ambiente de homologação</span>
}
