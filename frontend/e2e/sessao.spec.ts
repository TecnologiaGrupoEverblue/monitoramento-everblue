import { aguardarTela, expect, test } from './apoio'

/** Roteiro "sessão expirada" (1.7.1): sessão caída nunca deixa tela aberta. */
const AVISO = 'Sua sessão expirou. Entre novamente para continuar.'

test.describe('Sessão expirada', () => {
  test('cookie apagado e clique num menu: login com o aviso, sem tela quebrada; reabrir sem sessão não mostra aviso', async ({ pagina: p, context }) => {
    await p.goto('/monitoramento')
    await aguardarTela(p)
    await context.clearCookies()
    // Clique num menu = navegação dentro do sistema (sem recarregar), que consulta a API.
    await p.evaluate(() => {
      history.pushState({}, '', '/comites')
      dispatchEvent(new PopStateEvent('popstate'))
    })
    await expect(p).toHaveURL(/\/login\?erro=expirado/)
    await expect(p.getByText(AVISO)).toBeVisible()
    // Abrir o sistema do zero sem sessão (primeira visita): login sem o aviso.
    await p.goto('/comites')
    await expect(p).toHaveURL(/\/login\?destino=%2Fcomites$/)
    await expect(p.getByText(AVISO)).toHaveCount(0)
  })

  test('volta para a aba com a sessão caída: login com o aviso sem clicar em nada', async ({ pagina: p, context }) => {
    await p.goto('/')
    await aguardarTela(p)
    await context.clearCookies()
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(p).toHaveURL(/\/login\?erro=expirado&destino=%2F/)
    await expect(p.getByText(AVISO)).toBeVisible()
  })

  test('botão Sair: login SEM o aviso', async ({ pagina: p }) => {
    await p.goto('/')
    await aguardarTela(p)
    await p.getByRole('button', { name: /Administrador Local|Conta de Administrador Local/ }).first().click()
    await p.getByRole('button', { name: 'Sair' }).click()
    await expect(p).toHaveURL(/\/login$/)
    await expect(p.getByText(AVISO)).toHaveCount(0)
  })
})
