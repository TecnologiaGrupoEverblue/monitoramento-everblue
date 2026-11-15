import { test as base, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { ARQUIVO_SESSAO } from '../playwright.config'

/** Página já autenticada como administrador local (sessão do servidor E2E). */
export const test = base.extend<{ pagina: Page }>({
  pagina: async ({ page, context }, usar) => {
    const [nome, valor] = readFileSync(ARQUIVO_SESSAO, 'utf8').trim().split(/=(.*)/s)
    await context.addCookies([{ name: nome, value: valor, domain: 'localhost', path: '/' }])
    await usar(page)
  },
})
export { expect }

export const ROTAS = [
  ['/', 'Dashboard Executivo'],
  ['/monitoramento', 'Clientes em Monitoramento'],
  ['/saida-de-risco', 'Saída de Risco'],
  ['/juridico', 'Jurídico'],
  ['/planos-de-acao', 'Planos de Ação'],
  ['/gerentes-plataformas', 'Visão por Gerente / Plataforma'],
  ['/comites', 'Comitês / Atas'],
  ['/historico', 'Histórico'],
  ['/foto-bitfin', 'Foto do Bitfin'],
  ['/mapa-garantias', 'Mapa de Garantias'],
  ['/arquivos', 'Central de Arquivos'],
  ['/cadastros', 'Parâmetros'],
  ['/clientes/cli_10', null],
] as const

/** Espera a tela terminar de carregar (sem "Carregando…" visível). */
export async function aguardarTela(p: Page) {
  await p.locator('main h1').first().waitFor()
  await expect(p.locator('main [role=status]', { hasText: /Carregando/ })).toHaveCount(0, { timeout: 15_000 })
}
