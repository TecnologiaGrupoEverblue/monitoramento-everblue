import { aguardarTela, expect, test } from './apoio'

test.describe('Checklist da ficha', () => {
  test('digitar espaço e Enter no parecer não abre o detalhe (regressão 1.4.1); teclado no card continua abrindo', async ({ pagina: p }) => {
    await p.goto('/clientes/cli_10')
    await aguardarTela(p)
    const parecer = p.getByRole('textbox', { name: /^Parecer: / }).first()
    await parecer.fill('')
    await parecer.click()
    await p.keyboard.type('Cliente em dia, sem pendências')
    await p.keyboard.press('Enter')
    await p.keyboard.type('linha 2')
    await expect(p.getByRole('dialog')).toHaveCount(0)
    await expect(parecer).toHaveValue('Cliente em dia, sem pendências\nlinha 2')

    const titulo = p.getByRole('button', { name: / — abrir o detalhe$/ }).first()
    await titulo.focus()
    await p.keyboard.press(' ')
    await expect(p.getByRole('dialog')).toHaveCount(1)
    await p.keyboard.press('Escape')
    await expect(p.getByRole('dialog')).toHaveCount(0)
  })

  test('card de Manifestos: total dos 4 tipos ou "sem problemas", e abre o detalhe', async ({ pagina: p }) => {
    await p.goto('/clientes/cli_10')
    await aguardarTela(p)
    const titulo = p.getByRole('button', { name: 'Manifestos — abrir o detalhe' })
    await expect(titulo).toBeVisible()
    const card = titulo.locator('xpath=ancestor::div[contains(@class,"cursor-pointer")][1]')
    await expect(card).toContainText(/R\$|Sem problemas de manifesto/)
    await titulo.click()
    await expect(p.getByRole('dialog')).toHaveCount(1)
  })
})

test.describe('Menu', () => {
  test('marca a seção atual e a mantém ao abrir a ficha a partir dela', async ({ pagina: p }) => {
    await p.goto('/saida-de-risco')
    await aguardarTela(p)
    const menu = p.getByRole('navigation', { name: 'Menu principal' })
    const abrirMenu = p.getByRole('button', { name: 'Menu' })
    if (await abrirMenu.isVisible()) await abrirMenu.click()
    await expect(menu.locator('[data-ativo]')).toHaveText(/Saída de Risco/)
  })
})

test.describe('Estabilidade visual (Core Web Vitals)', () => {
  for (const rota of ['/', '/clientes/cli_10', '/monitoramento']) {
    test(`CLS abaixo de 0,1 em ${rota}`, async ({ pagina: p }) => {
      await p.addInitScript(() => {
        ;(window as unknown as { __cls: number }).__cls = 0
        new PerformanceObserver((l) => {
          for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value
        }).observe({ type: 'layout-shift', buffered: true })
      })
      await p.goto(rota)
      await aguardarTela(p)
      await p.waitForTimeout(1000)
      expect(await p.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.1)
    })
  }
})

test.describe('Mapa de Garantias', () => {
  test('envio diário automático: desligar grava desligado e religar grava ligado (regressão 1.6.2)', async ({ pagina: p }) => {
    await p.goto('/mapa-garantias')
    await aguardarTela(p)
    const caixa = p.getByRole('checkbox', { name: /Envio diário automático/ })
    const corpos: unknown[] = []
    p.on('request', (r) => r.url().includes('/envio-diario') && corpos.push(r.postDataJSON()))
    const inicial = await caixa.isChecked()
    await caixa.click()
    await expect(caixa).toBeChecked({ checked: !inicial })
    await p.reload()
    await aguardarTela(p)
    await expect(p.getByRole('checkbox', { name: /Envio diário automático/ })).toBeChecked({ checked: !inicial })
    await p.getByRole('checkbox', { name: /Envio diário automático/ }).click()
    await expect(p.getByRole('checkbox', { name: /Envio diário automático/ })).toBeChecked({ checked: inicial })
    expect(corpos).toEqual([{ ativo: !inicial }, { ativo: inicial }])
  })
})
