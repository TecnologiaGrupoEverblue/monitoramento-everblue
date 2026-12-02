/**
 * Fim de sessão — ponto ÚNICO (1.7.1, roteiro "sessão expirada", igual à
 * Intranet v57e). Toda saída do sistema passa por aqui; um teste automático
 * (`sessao.test.ts`) falha se alguém chamar a saída ou mandar para o login
 * direto de outra tela.
 *
 *   sair()                        botão Sair: encerra e vai ao login SEM aviso;
 *   irParaLoginSessaoExpirada()   sessão caiu: encerra e vai ao login COM o
 *                                 aviso "Sua sessão expirou…", por navegação
 *                                 completa (descarta o estado da tela);
 *   respostaSemSessao(url, r)     reconhece 401 (ou desvio para o login) de
 *                                 /api/ do próprio domínio, fora o login;
 *   conferirSessao()              pergunta ao servidor sem contar como uso.
 *
 * Um 401 isolado só derruba depois de `conferirSessao()` confirmar que a
 * sessão caiu. 403 (sem permissão) nunca derruba.
 *
 * Usa `fetch` direto (e não o cliente HTTP) de propósito: o cliente HTTP
 * chama este módulo ao receber 401 — passar por ele aqui faria um laço.
 */
export const URL_SAIR = '/api/v1/sessao/sair'
export const URL_SESSAO = '/api/v1/sessao'
export const CABECALHO_VERIFICACAO = 'x-sessao-verificacao'
export const CODIGO_LOGIN_EXPIRADO = 'expirado'

let saindo = false
/** Navegação completa (troca de página). Substituível só nos testes. */
let navegar = (url: string) => window.location.replace(url)

/** Já está saindo (pelo botão ou por sessão caída): ninguém mais derruba. */
export function estaSaindo(): boolean {
  return saindo
}

function caminhoAtual(): string {
  return `${window.location.pathname}${window.location.search}`
}

/** Encerra no servidor (apaga o cookie: sem laço de login) sem esperar demais. */
async function encerrarNoServidor(): Promise<void> {
  const controle = new AbortController()
  const prazo = window.setTimeout(() => controle.abort(), 3000)
  try {
    await fetch(URL_SAIR, { method: 'POST', credentials: 'same-origin', headers: { accept: 'application/json' }, signal: controle.signal })
  } catch {
    // Sem rede ou servidor fora: a navegação para o login acontece do mesmo jeito.
  } finally {
    window.clearTimeout(prazo)
  }
}

/** Botão Sair: login sem aviso. */
export async function sair(): Promise<void> {
  if (saindo) return
  saindo = true
  await encerrarNoServidor()
  navegar('/login')
}

/** Sessão caída: login com o aviso, voltando depois para onde a pessoa estava. */
export async function irParaLoginSessaoExpirada(): Promise<void> {
  if (saindo) return
  saindo = true
  const destino = caminhoAtual()
  await encerrarNoServidor()
  navegar(`/login?erro=${CODIGO_LOGIN_EXPIRADO}&destino=${encodeURIComponent(destino)}`)
}

/** Abertura do sistema sem sessão válida: com aviso se a sessão existia e
 * caiu; sem aviso na primeira visita; 403 sem acesso vai à tela própria. */
export async function irParaLogin(codigo: string): Promise<void> {
  if (codigo === 'sessao_expirada') return irParaLoginSessaoExpirada()
  if (saindo) return
  saindo = true
  if (codigo === 'sem_acesso') {
    navegar('/acesso-negado?motivo=sem_acesso')
    return
  }
  navegar(`/login?destino=${encodeURIComponent(caminhoAtual())}`)
}

/** Rotas do próprio login: um 401 delas é resposta normal, não sessão caída. */
const ROTAS_DO_LOGIN = ['/api/v1/autenticacao', '/api/v1/sessao/sair', '/entrar', '/oauth']

/** 401 (ou desvio para a tela de login) vindo de /api/ do próprio domínio. */
export function respostaSemSessao(url: string, resposta: { status: number; redirected?: boolean; url?: string }): boolean {
  let alvo: URL
  try {
    alvo = new URL(url, window.location.origin)
  } catch {
    return false
  }
  if (alvo.origin !== window.location.origin || !alvo.pathname.startsWith('/api/')) return false
  if (ROTAS_DO_LOGIN.some((r) => alvo.pathname.startsWith(r))) return false
  if (resposta.status === 401) return true
  if (resposta.redirected && resposta.url) {
    try {
      return new URL(resposta.url).pathname === '/login'
    } catch {
      return false
    }
  }
  return false
}

export type EstadoSessao = 'ATIVA' | 'CAIU' | 'INDETERMINADO'

/**
 * Pergunta ao servidor se a sessão continua (sem contar como uso). Sem rede
 * ou servidor fora do ar = INDETERMINADO (não derruba: a pessoa vê o erro da
 * tela e pode tentar de novo). 403 = sem permissão, não é sessão caída.
 */
export async function conferirSessao(): Promise<EstadoSessao> {
  try {
    const r = await fetch(URL_SESSAO, { credentials: 'same-origin', headers: { accept: 'application/json', [CABECALHO_VERIFICACAO]: '1' } })
    if (r.ok) return 'ATIVA'
    if (r.status === 401) return 'CAIU'
    return 'INDETERMINADO'
  } catch {
    return 'INDETERMINADO'
  }
}

/** 401 de uma chamada: confere e, só se caiu mesmo, vai ao login com o aviso. */
export async function tratarRespostaSemSessao(): Promise<EstadoSessao> {
  if (saindo) return 'CAIU'
  const estado = await conferirSessao()
  if (estado === 'CAIU') await irParaLoginSessaoExpirada()
  return estado
}

/** Só para os testes. */
export function reiniciarParaTeste(navegacao?: (url: string) => void): void {
  saindo = false
  if (navegacao) navegar = navegacao
}
