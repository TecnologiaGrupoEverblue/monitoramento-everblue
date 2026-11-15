import AxeBuilder from '@axe-core/playwright'
import { aguardarTela, expect, ROTAS, test } from './apoio'

/** WCAG 2.2 A/AA em todas as telas, no desktop e no celular, sem rolagem
 * horizontal involuntária e sem erro no console. */
for (const [rota, titulo] of ROTAS) {
  test(`acessibilidade e layout: ${rota}`, async ({ pagina: p }) => {
    const erros: string[] = []
    p.on('pageerror', (e) => erros.push(e.message))
    p.on('console', (m) => m.type() === 'error' && erros.push(m.text()))
    await p.goto(rota)
    await aguardarTela(p)
    if (titulo) await expect(p.locator('main h1').first()).toHaveText(titulo)

    const r = await new AxeBuilder({ page: p })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      // Gráficos: SVG desenhado pela biblioteca, com resumo em texto ao lado.
      .exclude('.recharts-wrapper')
      .analyze()
    const achados = r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
    expect(achados, achados.join('\n')).toEqual([])

    const sobra = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(sobra, 'rolagem horizontal da página').toBeLessThanOrEqual(0)
    expect(erros).toEqual([])
  })
}
