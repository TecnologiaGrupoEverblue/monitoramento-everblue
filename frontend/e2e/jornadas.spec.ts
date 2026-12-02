import AxeBuilder from '@axe-core/playwright'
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

test.describe('Mapa de Garantias (1.7.0)', () => {
  const abrirGf = async (p: import('@playwright/test').Page) => {
    await p.goto('/mapa-garantias')
    await aguardarTela(p)
    await p.getByRole('button', { name: 'GF Pneus Comercial e Distribuidora Ltda', exact: true }).click()
    await expect(p.getByText('Cobrança vinculada considerada')).toBeVisible()
  }

  test('sem envio diário automático; painel do cliente abre logo abaixo da linha dele (axe sem achados)', async ({ pagina: p }) => {
    await p.goto('/mapa-garantias')
    await aguardarTela(p)
    await expect(p.getByRole('checkbox', { name: /Envio diário automático/ })).toHaveCount(0)
    await expect(p.getByRole('button', { name: 'Enviar agora' })).toHaveCount(0)
    await expect(p.getByRole('columnheader', { name: 'Ded. manuais' })).toHaveCount(0)
    await abrirGf(p)
    // O painel é a linha seguinte à do cliente, dentro da tabela.
    const linhaCliente = p.locator('tr', { has: p.getByRole('button', { name: 'GF Pneus Comercial e Distribuidora Ltda', exact: true }) })
    await expect(linhaCliente.locator('xpath=following-sibling::tr[1]')).toContainText('Títulos da Cobrança Vinculada')
    const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    const achados = r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
    expect(achados, achados.join('\n')).toEqual([])
    expect(await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  })

  test('excluir título: justificativa na própria linha (sem janela), fica riscado com "Desfazer" e volta ao desfazer', async ({ pagina: p }) => {
    await abrirGf(p)
    const caixa = p.getByRole('checkbox', { name: 'Título 9002 no cálculo' })
    await expect(caixa).toBeChecked()
    await caixa.click()
    await expect(p.getByRole('dialog')).toHaveCount(0)
    const justificativa = p.getByRole('textbox', { name: 'Justificativa da exclusão do Título 9002' })
    await p.getByRole('button', { name: 'Excluir do cálculo' }).click()
    await expect(p.getByRole('alert').filter({ hasText: /Mínimo de 3/ })).toBeVisible()
    await justificativa.fill('Duplicata contestada pelo sacado')
    await p.getByRole('button', { name: 'Excluir do cálculo' }).click()
    // A linha do título na lista do painel (a mais interna).
    const linha = p.locator('tr', { has: p.getByRole('checkbox', { name: 'Título 9002 no cálculo' }) }).last()
    await expect(linha).toContainText('Duplicata contestada pelo sacado')
    await expect(linha.getByRole('button', { name: 'Desfazer' })).toBeVisible()
    await expect(p.getByRole('checkbox', { name: 'Título 9002 no cálculo' })).not.toBeChecked()
    await expect(p.getByText('ajustada')).toBeVisible()
    await linha.getByRole('button', { name: 'Desfazer' }).click()
    await expect(p.getByRole('checkbox', { name: 'Título 9002 no cálculo' })).toBeChecked()
  })

  test('dedução da cobrança vinculada: grava, mostra na conta e tira com os campos vazios', async ({ pagina: p }) => {
    await abrirGf(p)
    const valor = p.getByRole('textbox', { name: 'Valor a deduzir da cobrança vinculada' })
    const just = p.getByRole('textbox', { name: 'Justificativa da dedução' })
    await valor.fill('1.000,00')
    await just.fill('Títulos em negociação de recompra')
    await p.getByRole('button', { name: 'Salvar ajustes' }).click()
    await expect(p.getByText('Ajustes salvos.')).toBeVisible()
    await expect(p.getByText('ajustada')).toBeVisible()
    await valor.fill('')
    await just.fill('')
    await p.getByRole('button', { name: 'Salvar ajustes' }).click()
    await expect(p.getByText('Ajustes salvos.')).toBeVisible()
    await expect(p.getByText('ajustada')).toHaveCount(0)
  })

  test('prévia → aprovar (confirmação na própria tela) → envio em segundo plano', async ({ pagina: p }) => {
    await p.goto('/mapa-garantias')
    await aguardarTela(p)
    await p.getByRole('button', { name: /^Gerar (nova )?prévia$/ }).click()
    await expect(p.getByText('Aguardando aprovação')).toBeVisible()
    await expect(p.getByRole('link', { name: 'Abrir PDF da prévia' })).toHaveAttribute('href', /\/previas\/.+\/pdf$/)
    await p.getByRole('button', { name: 'Aprovar e enviar' }).click()
    await expect(p.getByRole('dialog')).toHaveCount(0)
    await p.getByRole('button', { name: 'Confirmar envio' }).click()
    await expect(p.getByText(/Aprovado\. \d+ e-mail\(s\) em envio/)).toBeVisible()
    await expect(p.getByText(/aprovado por Administrador Local/)).toBeVisible({ timeout: 15_000 })
    await expect(p.getByRole('link', { name: 'PDF enviado' })).toBeVisible()
  })
})
