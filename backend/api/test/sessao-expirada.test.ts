/** Sessão expirada (1.7.1, roteiro "sessão expirada — IA e Monitoramento"):
 * no máximo SESSAO_HORAS desde o login e SESSAO_INATIVIDADE_MINUTOS sem uso.
 * A conferência da tela e a saúde dos serviços não contam como uso. */
import { describe, expect, it } from 'vitest'
import { decodeJwt } from 'jose'
import { comporDependencias } from '../src/composicao'
import { construirServidor } from '../src/http/servidor'
import { ArmazenamentoMemoria } from '../src/infra/armazenamento'
import { FonteFotoNenhuma } from '../src/identidade/fontesFoto'
import { COOKIE_SESSAO } from '../src/seguranca/sessao'
import { configTeste } from './apoio'
import { bancoLimpo, temBanco } from './banco'

const cookieDe = (set: string | string[] | undefined) => {
  const lista = Array.isArray(set) ? set : set ? [set] : []
  const linha = lista.find((c) => c.startsWith(`${COOKIE_SESSAO}=`))
  return linha ? linha.split(';')[0].slice(COOKIE_SESSAO.length + 1) : null
}

describe.skipIf(!temBanco)('sessão expirada', () => {
  it('60 min sem uso: 401 "sessao_expirada" e cookie apagado; o uso renova sem estender o fim da sessão', async () => {
    const banco = await bancoLimpo()
    const deps = comporDependencias(configTeste({ DIRETORIO_URL: '', DIRETORIO_INTEGRATION_SECRET: '' }), { banco, armazenamento: new ArmazenamentoMemoria(), fonteFoto: new FonteFotoNenhuma() })
    const app = await construirServidor(deps, { log: false })
    try {
      expect(deps.cfg.sessaoInatividadeMinutos).toBe(60)
      const { rows } = await banco.pool.query(`INSERT INTO usuario (email, nome, perfil, origem) VALUES ('a@grupoeverblue.com.br', 'A', 'leitor', 'local') RETURNING id`)
      const token = await deps.sessao.emitir(String(rows[0].id))
      const s = (await deps.sessao.lerSessao(token))!
      const agora = Math.floor(Date.now() / 1000)
      const comUso = async (segundosAtras: number) => deps.sessao.renovarUso(s, agora - segundosAtras)
      const get = (url: string, t: string, cab: Record<string, string> = {}) => app.inject({ method: 'GET', url, headers: { cookie: `${COOKIE_SESSAO}=${t}`, ...cab } })

      // Mais de 60 min parado: cai, com o código próprio, e o cookie é apagado.
      const parado = await get('/api/v1/sessao', await comUso(61 * 60))
      expect(parado.statusCode).toBe(401)
      expect(parado.json().codigo).toBe('sessao_expirada')
      expect(cookieDe(parado.headers['set-cookie'])).toBe('')

      // 2 min parado: a conferência da tela responde 200 e NÃO conta como uso.
      const recente = await comUso(120)
      const conferencia = await get('/api/v1/sessao', recente, { 'x-sessao-verificacao': '1' })
      expect(conferencia.statusCode).toBe(200)
      expect(cookieDe(conferencia.headers['set-cookie'])).toBeNull()
      // A saúde dos serviços também não conta.
      expect(cookieDe((await get('/api/health/intranet', recente)).headers['set-cookie'])).toBeNull()

      // Uso de verdade renova o último uso, com o MESMO fim (login + 8 h).
      const uso = await get('/api/v1/sessao', recente)
      expect(uso.statusCode).toBe(200)
      const novo = cookieDe(uso.headers['set-cookie'])!
      const p = decodeJwt(novo)
      expect(p.exp).toBe(s.exp)
      expect(p.jti).toBe(s.jti)
      expect(Number(p.uso)).toBeGreaterThanOrEqual(agora)

      // Uso há menos de 1 min: não reemite (sem cookie a cada clique).
      expect(cookieDe((await get('/api/v1/sessao', await comUso(10))).headers['set-cookie'])).toBeNull()

      // Sem cookie: 401 comum (não houve sessão).
      expect((await app.inject({ method: 'GET', url: '/api/v1/sessao' })).json().codigo).toBe('nao_autenticado')
    } finally {
      await app.close()
      await banco.encerrar()
    }
  })

  it('token emitido antes da 1.7.1 (sem "uso") conta a inatividade a partir do login', async () => {
    const banco = await bancoLimpo()
    const deps = comporDependencias(configTeste({ DIRETORIO_URL: '', DIRETORIO_INTEGRATION_SECRET: '' }), { banco, armazenamento: new ArmazenamentoMemoria(), fonteFoto: new FonteFotoNenhuma() })
    try {
      const { SignJWT } = await import('jose')
      const antigo = await new SignJWT({})
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject('u1')
        .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
        .setExpirationTime('8h')
        .setAudience('everblue-monitoramento')
        .sign(new TextEncoder().encode('a'.repeat(64)))
      const s = await deps.sessao.lerSessao(antigo)
      expect(s!.uso).toBe(s!.iat)
    } finally {
      await banco.encerrar()
    }
  })
})
