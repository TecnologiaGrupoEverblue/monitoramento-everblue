/**
 * Sessão da aplicação: JWT HS256 em cookie HttpOnly.
 *
 * O token carrega só o identificador do usuário; perfil e situação (`ativo`)
 * são relidos do banco a cada requisição, para que desativar alguém corte
 * todas as sessões dele na hora.
 *
 * Política igual à da Intranet (1.7.1, roteiro "sessão expirada"): no máximo
 * `SESSAO_HORAS` desde o login (o `exp` nunca é estendido) e
 * `SESSAO_INATIVIDADE_MINUTOS` sem uso. O último uso vai no próprio token
 * (`uso`, segundos) e é atualizado reemitindo o cookie com o MESMO `exp`.
 */
import { randomUUID } from 'node:crypto'
import { jwtVerify, SignJWT } from 'jose'

export const COOKIE_SESSAO = 'emon_sessao'
export const COOKIE_RENOVACAO = 'emon_renov'
export const VALIDADE_RENOVACAO_S = 90

export interface SessaoLida {
  usuarioId: string
  /** Último uso (segundos desde 1970). */
  uso: number
  /** Fim absoluto da sessão (login + SESSAO_HORAS). */
  exp: number
  iat: number
  jti: string
}

export class EmissorSessao {
  private readonly chave: Uint8Array

  constructor(
    segredo: string,
    private readonly horas: number,
  ) {
    this.chave = new TextEncoder().encode(segredo)
  }

  get validadeSegundos(): number {
    return this.horas * 3600
  }

  async emitir(usuarioId: string): Promise<string> {
    return new SignJWT({ uso: Math.floor(Date.now() / 1000) })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(usuarioId)
      .setIssuedAt()
      .setExpirationTime(`${this.horas}h`)
      .setJti(randomUUID())
      .setAudience('everblue-monitoramento')
      .sign(this.chave)
  }

  /** Sessão com o último uso. Token anterior à 1.7.1 (sem `uso`) usa a hora do login. */
  async lerSessao(token: string | undefined): Promise<SessaoLida | null> {
    if (!token) return null
    try {
      const { payload } = await jwtVerify(token, this.chave, { algorithms: ['HS256'], audience: 'everblue-monitoramento' })
      if (typeof payload.sub !== 'string' || typeof payload.exp !== 'number') return null
      const iat = typeof payload.iat === 'number' ? payload.iat : 0
      const uso = typeof payload.uso === 'number' ? payload.uso : iat
      return { usuarioId: payload.sub, uso, exp: payload.exp, iat, jti: typeof payload.jti === 'string' ? payload.jti : randomUUID() }
    } catch {
      return null
    }
  }

  /** Mesmo login (iat, exp e jti), com o último uso atualizado. */
  async renovarUso(s: SessaoLida, agoraS: number): Promise<string> {
    return new SignJWT({ uso: agoraS })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(s.usuarioId)
      .setIssuedAt(s.iat)
      .setExpirationTime(s.exp)
      .setJti(s.jti)
      .setAudience('everblue-monitoramento')
      .sign(this.chave)
  }

  async ler(token: string | undefined): Promise<string | null> {
    if (!token) return null
    try {
      const { payload } = await jwtVerify(token, this.chave, { algorithms: ['HS256'], audience: 'everblue-monitoramento' })
      return typeof payload.sub === 'string' ? payload.sub : null
    } catch {
      return null
    }
  }
}
