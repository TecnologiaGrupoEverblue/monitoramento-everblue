import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { conferirSessao, irParaLogin, irParaLoginSessaoExpirada, reiniciarParaTeste, respostaSemSessao, sair, tratarRespostaSemSessao } from './sessao'

describe('módulo único de sessão (1.7.1)', () => {
  const navegou: string[] = []
  const chamadas: { url: string; init?: RequestInit }[] = []
  let respostaSessao: () => Promise<Response>
  beforeEach(() => {
    navegou.length = 0
    chamadas.length = 0
    reiniciarParaTeste((u) => navegou.push(u))
    respostaSessao = async () => new Response('{}', { status: 401 })
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      chamadas.push({ url, init })
      if (url === '/api/v1/sessao') return respostaSessao()
      return new Response(null, { status: 204 })
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('reconhece 401 e desvio para o login só em /api/ do próprio domínio, fora as rotas do login; 403 não', () => {
    expect(respostaSemSessao('/api/v1/carteira', { status: 401 })).toBe(true)
    expect(respostaSemSessao('/api/v1/carteira', { status: 200, redirected: true, url: `${window.location.origin}/login?x=1` })).toBe(true)
    expect(respostaSemSessao('/api/v1/carteira', { status: 403 })).toBe(false)
    expect(respostaSemSessao('https://outro.dominio/api/v1/x', { status: 401 })).toBe(false)
    expect(respostaSemSessao('/api/v1/autenticacao/emergencia', { status: 401 })).toBe(false)
    expect(respostaSemSessao('/api/v1/sessao/sair', { status: 401 })).toBe(false)
    expect(respostaSemSessao('/login', { status: 401 })).toBe(false)
  })

  it('confere sem contar como uso; sem rede ou 5xx não derruba', async () => {
    expect(await conferirSessao()).toBe('CAIU')
    expect((chamadas[0].init!.headers as Record<string, string>)['x-sessao-verificacao']).toBe('1')
    respostaSessao = async () => new Response('{}', { status: 200 })
    expect(await conferirSessao()).toBe('ATIVA')
    respostaSessao = async () => new Response('{}', { status: 503 })
    expect(await conferirSessao()).toBe('INDETERMINADO')
    respostaSessao = async () => {
      throw new TypeError('rede')
    }
    expect(await conferirSessao()).toBe('INDETERMINADO')
  })

  it('401 isolado com a sessão de pé não derruba; caiu: encerra e vai ao login com o aviso (uma vez só)', async () => {
    respostaSessao = async () => new Response('{}', { status: 200 })
    expect(await tratarRespostaSemSessao()).toBe('ATIVA')
    expect(navegou).toEqual([])
    respostaSessao = async () => new Response('{}', { status: 401 })
    await Promise.all([tratarRespostaSemSessao(), tratarRespostaSemSessao()])
    expect(navegou).toHaveLength(1)
    expect(navegou[0]).toMatch(/^\/login\?erro=expirado&destino=/)
    expect(chamadas.some((c) => c.url === '/api/v1/sessao/sair' && c.init?.method === 'POST')).toBe(true)
  })

  it('botão Sair vai ao login SEM aviso; primeira visita sem sessão também', async () => {
    await sair()
    expect(navegou).toEqual(['/login'])
    reiniciarParaTeste((u) => navegou.push(u))
    await irParaLogin('nao_autenticado')
    expect(navegou[1]).toMatch(/^\/login\?destino=/)
    reiniciarParaTeste((u) => navegou.push(u))
    await irParaLogin('sessao_expirada')
    expect(navegou[2]).toMatch(/^\/login\?erro=expirado/)
    reiniciarParaTeste((u) => navegou.push(u))
    await irParaLoginSessaoExpirada()
    await sair() // já saindo: nada a mais
    expect(navegou).toHaveLength(4)
  })

  it('trava: ninguém chama a saída nem manda para o login fora do módulo de sessão', () => {
    // Todo o código da interface (exceto testes), como texto.
    const fontes = import.meta.glob(['../**/*.ts', '../**/*.tsx', '!../**/*.test.ts', '!../**/*.test.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
    expect(Object.keys(fontes).length).toBeGreaterThan(50)
    const proibido = /\/sessao\/sair|location\.(assign|replace|href\s*=)\(?\s*[`'"]\/login/
    const achados = Object.entries(fontes)
      .filter(([arquivo, texto]) => arquivo !== './sessao.ts' && !arquivo.endsWith('/sessao/sessao.ts') && proibido.test(texto))
      .map(([arquivo]) => arquivo)
    expect(achados).toEqual([])
  })
})
