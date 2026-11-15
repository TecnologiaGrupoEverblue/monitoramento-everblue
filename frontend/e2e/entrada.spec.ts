import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

/** Telas de entrada (padrão V26, login aprovado em 12/11/2026) — sem sessão. */
for (const [rota, titulo] of [
  ['/login', 'Entrar com Microsoft'],
  ['/acesso-negado?motivo=nao_cadastrado&atendimento=a1b2c3d4-0000-4000-8000-000000000001', 'Solicitar acesso ao suporte'],
  ['/entrar/emergencia', 'Entrar'],
] as const) {
  test(`entrada: ${rota.split('?')[0]} no padrão, acessível e sem rolagem lateral`, async ({ page: p }) => {
    await p.goto(rota)
    await expect(p.getByRole('heading', { level: 1, name: 'Monitoramento Everblue' })).toBeVisible()
    await expect(p.getByRole('button', { name: titulo }).or(p.getByRole('link', { name: titulo }))).toBeVisible()
    await expect(p.locator('.login-logo')).toHaveAttribute('src', /everblue-logo-v2/)
    await expect(p.locator('.login-lembrete')).toContainText('A Everblue nunca pede sua senha')
    await expect(p.locator('.login-lembrete')).toContainText('Confira se o endereço é')
    const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
    expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
}

test('entrar: botão gelo com escudo; ao clicar vira "Conectando à Microsoft…" e fica desabilitado', async ({ page: p }) => {
  await p.route('**/entrar/entra**', (rota) => rota.fulfill({ status: 204, body: '' }))
  await p.goto('/login?erro=entra_indisponivel')
  await expect(p.getByRole('alert').filter({ hasText: 'A Microsoft não respondeu agora' })).toContainText('suporte@grupoeverblue.com.br')
  await expect(p.getByText('Ambiente de homologação')).toBeVisible()
  const botao = p.getByRole('button', { name: 'Entrar com Microsoft' })
  await expect(botao).toHaveClass(/botao-microsoft/)
  await botao.click()
  await expect(p.getByRole('button', { name: 'Conectando à Microsoft…' })).toBeDisabled()
})

test('recusa por cadastro (link antigo) vai para "Acesso não autorizado" com o motivo certo', async ({ page: p }) => {
  await p.goto('/login?erro=inativo')
  await expect(p).toHaveURL(/\/acesso-negado\?motivo=inativo/)
  await expect(p.getByRole('alert')).toContainText('Seu acesso está bloqueado')
})
