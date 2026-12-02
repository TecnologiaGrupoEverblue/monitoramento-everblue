/**
 * Mapa de Garantias em PDF (anexo) e no corpo do e-mail — 1.7.0.
 *
 * O PDF segue a planilha da área (A4 paisagem, valores com centavos), em
 * quatro grupos: Operações Estruturadas, Garantia Desconsiderada, Garantia
 * Constituída e Saldo (sobra e falta). Cada cedente traz gerente e assistente
 * e, quando houve ajuste, uma linha de observação com a conta da cobrança
 * vinculada (Bitfin − títulos excluídos − dedução informada).
 *
 * Prévia: selo "Prévia — aguardando aprovação" e marca d'água. Aprovado:
 * selo "Aprovado para envio" com quem aprovou, data e hora.
 */
import PDFDocument from 'pdfkit'
import { formatarDocumento, formatarMoeda, type LinhaMapaGarantia } from '@monitoramento/dominio'
import { LOGO_EVERBLUE_CLARO } from './marcaPdf'

export interface CarimboMapa {
  modo: 'PREVIA' | 'APROVADO'
  /** "Gerada por X em dd/mm/aaaa hh:mm" ou "Aprovado por X em …". */
  texto: string
}

export interface ParametrosDocumentoMapa {
  linhas: LinhaMapaGarantia[]
  naoEncontrados: string[]
  fotoEm: string
  apuradoEm: string | null
  carimbo: CarimboMapa
}

const COR = {
  marinho: '#0b1d4a',
  ouro: '#d4af6a',
  bege: '#f6ebdd',
  roxo: '#5b2c8f',
  verdeCab: '#dcefdc',
  linha: '#c9cfdb',
  texto: '#101828',
  apagado: '#5b6474',
  falta: '#f8d4d4',
  faltaTxt: '#9b1c1c',
  sobra: '#d7f0dc',
  sobraTxt: '#0f5132',
  vermelho: '#c0262d',
}

/** Valor com centavos, sem "R$" (o cabeçalho diz "Valores em R$"). Zero = "-", sem dado = "—". */
export const valorMapa = (v: number | null | undefined): string =>
  v === null || v === undefined ? '—' : Math.abs(v) < 0.005 ? '-' : (v < 0 ? '-' : '') + Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const pct = (v: number | null) => (v === null ? '—' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`)
const manifesto = (l: LinhaMapaGarantia, status: 2 | 3 | 4) => l.manifesto.find((m) => m.status === status)?.valor ?? 0
const dataBr = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')
/** Helvetica do PDF é WinAnsi: troca o sinal de menos tipográfico. */
const pdfTexto = (s: string) => s.replace(/−/g, '-')

type Grupo = 'op' | 'des' | 'con' | 'sf'
interface Coluna {
  titulo: string
  largura: number
  valor: (l: LinhaMapaGarantia) => string
  grupo: Grupo
  alinhar?: 'left' | 'center' | 'right'
  vencido?: boolean
  negrito?: boolean
}

export const COLUNAS_PDF: Coluna[] = [
  { titulo: 'Cedente', largura: 80, valor: (l) => l.nome, grupo: 'op', alinhar: 'left', negrito: true },
  { titulo: 'Gerente / Assistente', largura: 70, valor: (l) => `G: ${l.gerente ?? 'não cadastrado'}\nA: ${l.assistente ?? 'não cadastrado'}`, grupo: 'op', alinhar: 'left' },
  { titulo: 'Fundo', largura: 48, valor: (l) => l.fundo, grupo: 'op', alinhar: 'left' },
  { titulo: 'Prod.', largura: 18, valor: () => 'NC', grupo: 'op', alinhar: 'center' },
  { titulo: 'Risco Nota\nComercial', largura: 41, valor: (l) => valorMapa(l.riscoNotaComercial), grupo: 'op' },
  { titulo: 'Vencido', largura: 40, valor: (l) => valorMapa(l.vencidoNotaComercial), grupo: 'op', vencido: true },
  { titulo: 'Exig. %', largura: 24, valor: (l) => pct(l.exigenciaPerc), grupo: 'op', alinhar: 'center' },
  { titulo: 'Exigibilidade', largura: 41, valor: (l) => valorMapa(l.exigibilidade), grupo: 'op' },
  { titulo: 'Tipo garantia', largura: 34, valor: (l) => l.tipoGarantia, grupo: 'op', alinhar: 'center' },
  { titulo: 'Cob. vinculada\ntotal', largura: 41, valor: (l) => valorMapa(l.cobrancaVinculada), grupo: 'op' },
  { titulo: 'Lastro\ninconsistente', largura: 40, valor: (l) => valorMapa(manifesto(l, 3)), grupo: 'des' },
  { titulo: 'Transação\ndesconhecida', largura: 40, valor: (l) => valorMapa(manifesto(l, 4)), grupo: 'des' },
  { titulo: 'Transação\nnão concluída', largura: 40, valor: (l) => valorMapa(manifesto(l, 2)), grupo: 'des' },
  { titulo: 'Títulos\nprorrogados', largura: 40, valor: (l) => valorMapa(l.prorrogados), grupo: 'des' },
  { titulo: 'Vencidos (vagão)', largura: 40, valor: (l) => valorMapa(l.efeitoVagao), grupo: 'des', vencido: true },
  { titulo: 'Garantias válidas', largura: 42, valor: (l) => valorMapa(l.garantiasValidas), grupo: 'con', negrito: true },
  { titulo: 'Conta gráfica', largura: 40, valor: (l) => valorMapa(l.totalContasGraficas), grupo: 'con' },
  { titulo: 'Garantia total', largura: 42, valor: (l) => valorMapa(l.garantiaTotal), grupo: 'con', negrito: true },
  { titulo: 'Sobra e falta', largura: 50, valor: (l) => valorMapa(l.sobraFalta), grupo: 'sf' },
]

/** Observações do cedente (abaixo da linha): ajustes, campos manuais, outras garantias e pontos a conferir. */
export function observacoesMapa(l: LinhaMapaGarantia): string[] {
  const o: string[] = []
  if (l.titulosExcluidos.quantidade > 0 || l.deducaoCobranca) {
    let t = `Cob. vinculada do Bitfin ${valorMapa(l.cobrancaVinculadaBitfin)}`
    if (l.titulosExcluidos.quantidade > 0) t += `  –  ${l.titulosExcluidos.quantidade} título(s) excluído(s) do cálculo ${valorMapa(l.titulosExcluidos.valor)}`
    if (l.deducaoCobranca) t += `  –  dedução informada ${valorMapa(l.deducaoCobranca.valor)} (${l.deducaoCobranca.justificativa}; ${l.deducaoCobranca.responsavel}, ${dataBr(l.deducaoCobranca.data)})`
    o.push(`${t}  =  ${valorMapa(l.cobrancaVinculada)} considerada.`)
  }
  if (l.concentracaoExcedida) o.push(`Concentração excedida: ${l.concentracaoExcedida.texto} (${l.concentracaoExcedida.responsavel})`)
  if (l.sacadoComRestricao) o.push(`Sacado com restrição: ${l.sacadoComRestricao.texto} (${l.sacadoComRestricao.responsavel})`)
  for (const g of l.outrasGarantias) o.push(`Outra garantia (não soma): ${g.tipo}${g.descricao ? ` — ${g.descricao}` : ''} ${valorMapa(g.valor)}`)
  for (const d of l.divergencias) o.push(`Conferir: ${d}`)
  return o
}

const FORMULA =
  'Cob. vinculada total = títulos em aberto da Cobrança Vinculada no Bitfin – títulos excluídos do cálculo – dedução informada.  Garantias válidas = cob. vinculada total – garantia desconsiderada (lastro inconsistente, transação desconhecida e não concluída, prorrogados e vencidos pelo efeito vagão; cada título deduzido uma única vez).  Garantia total = válidas + conta gráfica.  Sobra e falta = garantia total – exigibilidade.  Outras garantias não entram na garantia total.'

/** Linha de total (soma das colunas de valor). */
function linhaTotal(linhas: LinhaMapaGarantia[]): LinhaMapaGarantia {
  const s = (f: (l: LinhaMapaGarantia) => number | null) => Math.round(linhas.reduce((a, l) => a + (f(l) ?? 0), 0) * 100) / 100
  const base = linhas[0]
  return {
    ...base,
    nome: `Total (${linhas.length} cedentes)`,
    documento: '',
    fundo: '',
    riscoNotaComercial: s((l) => l.riscoNotaComercial),
    vencidoNotaComercial: s((l) => l.vencidoNotaComercial),
    exigenciaPerc: null,
    exigibilidade: s((l) => l.exigibilidade),
    tipoGarantia: '',
    cobrancaVinculada: s((l) => l.cobrancaVinculada),
    manifesto: ([2, 3, 4] as const).map((st) => ({ status: st, descricao: '', valor: s((l) => manifesto(l, st)) })),
    prorrogados: s((l) => l.prorrogados),
    efeitoVagao: s((l) => l.efeitoVagao),
    garantiasValidas: s((l) => l.garantiasValidas),
    totalContasGraficas: s((l) => l.totalContasGraficas),
    garantiaTotal: s((l) => l.garantiaTotal),
    sobraFalta: s((l) => l.sobraFalta),
  }
}

export function pdfMapa(p: ParametrosDocumentoMapa): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', bufferPages: true, margins: { top: 20, bottom: 20, left: 18, right: 18 }, info: { Title: 'Mapa de Garantias', Author: 'Monitoramento Everblue' } })
    const partes: Buffer[] = []
    doc.on('data', (b: Buffer) => partes.push(b))
    doc.on('end', () => resolve(Buffer.concat(partes)))
    doc.on('error', reject)

    const W = doc.page.width
    const X0 = 18
    const LARG = W - 36
    const k = LARG / COLUNAS_PDF.reduce((a, c) => a + c.largura, 0)
    const larg = COLUNAS_PDF.map((c) => c.largura * k)
    const xDe = (i: number) => X0 + larg.slice(0, i).reduce((a, b) => a + b, 0)
    const previa = p.carimbo.modo === 'PREVIA'

    const cabecalhoPagina = () => {
      doc.rect(0, 0, W, 50).fill(COR.marinho)
      doc.image(LOGO_EVERBLUE_CLARO, X0, 9, { height: 32 })
      doc.fillColor(COR.ouro).font('Helvetica-Bold').fontSize(15).text('MAPA DE GARANTIAS', X0 + 130, 12, { width: 320, lineBreak: false })
      doc
        .fillColor('#ffffff')
        .font('Helvetica')
        .fontSize(7.5)
        .text(`Posição do Bitfin de ${p.fotoEm}${p.apuradoEm ? ` (apuração ${p.apuradoEm})` : ''}  ·  Valores em R$`, X0 + 130, 31, { width: 360, lineBreak: false })
      const selo = previa ? 'PRÉVIA — AGUARDANDO APROVAÇÃO' : 'APROVADO PARA ENVIO'
      doc.font('Helvetica-Bold').fontSize(8)
      const lw = doc.widthOfString(selo) + 16
      doc.roundedRect(W - 18 - lw, 11, lw, 15, 3).fill(previa ? COR.ouro : '#2e7d4f')
      doc.fillColor(previa ? COR.marinho : '#ffffff').text(selo, W - 18 - lw, 15, { width: lw, align: 'center', lineBreak: false })
      doc.fillColor('#d6dbe6').font('Helvetica').fontSize(7).text(pdfTexto(p.carimbo.texto), W - 18 - 300, 31, { width: 300, align: 'right', lineBreak: false })
      if (previa) {
        doc.save().rotate(-20, { origin: [W / 2, 330] }).font('Helvetica-Bold').fontSize(72).fillColor(COR.ouro).fillOpacity(0.1).text('PRÉVIA', 0, 290, { width: W, align: 'center', lineBreak: false }).restore()
        doc.fillOpacity(1)
      }
      doc.y = 60
    }

    const GRUPOS: [Grupo, string, string, string][] = [
      ['op', 'OPERAÇÕES ESTRUTURADAS', COR.marinho, COR.ouro],
      ['des', 'GARANTIA DESCONSIDERADA', COR.bege, COR.marinho],
      ['con', 'GARANTIA CONSTITUÍDA', COR.verdeCab, COR.marinho],
      ['sf', 'SALDO', COR.marinho, COR.ouro],
    ]
    const cabecalhoTabela = () => {
      let y = doc.y
      for (const [g, nome, fundo, txt] of GRUPOS) {
        const is = COLUNAS_PDF.map((c, i) => (c.grupo === g ? i : -1)).filter((i) => i >= 0)
        const x = xDe(is[0])
        const w = is.reduce((a, i) => a + larg[i], 0)
        doc.rect(x + 1.5, y, w - 1.5, 20).fill(fundo)
        doc.fillColor(txt).font('Helvetica-Bold').fontSize(g === 'sf' ? 7.5 : 8.5).text(nome, x, y + 6, { width: w, align: 'center', characterSpacing: 0.6, lineBreak: false })
      }
      y += 22
      const h = 26
      COLUNAS_PDF.forEach((c, i) => {
        const x = xDe(i)
        const fundo = c.grupo === 'des' ? '#fbf4ec' : c.grupo === 'con' ? '#eef7ee' : '#e8ecf5'
        const borda = i > 0 && COLUNAS_PDF[i - 1].grupo !== c.grupo ? 1.5 : 0
        doc.rect(x + borda, y, larg[i] - borda, h).fill(fundo)
        const cor = c.vencido ? COR.vermelho : c.grupo === 'des' ? COR.roxo : COR.marinho
        doc.fillColor(cor).font('Helvetica-Bold').fontSize(5.3)
        const th = doc.heightOfString(c.titulo, { width: larg[i] - 2, align: 'center' })
        doc.text(c.titulo, x + 1, y + (h - th) / 2, { width: larg[i] - 2, align: 'center' })
      })
      doc.moveTo(X0, y + h).lineTo(X0 + LARG, y + h).strokeColor(COR.marinho).lineWidth(1).stroke()
      doc.y = y + h + 1
    }

    const desenharLinha = (l: LinhaMapaGarantia, indice: number, total: boolean) => {
      const obs = total ? [] : observacoesMapa(l).map(pdfTexto)
      doc.font('Helvetica').fontSize(6)
      const alturas = COLUNAS_PDF.map((c, i) => {
        const texto = !c.alinhar || c.alinhar === 'right' ? 'x' : pdfTexto(c.valor(l))
        return doc.heightOfString(total && i > 0 ? 'x' : texto, { width: larg[i] - 5 }) + (i === 0 && !total ? 8 : 0)
      })
      doc.font('Helvetica-Oblique').fontSize(6)
      const hObs = obs.reduce((a, t) => a + doc.heightOfString(`• ${t}`, { width: LARG - 12 }) + 2.5, obs.length ? 3 : 0)
      const h = Math.max(20, Math.max(...alturas) + 12)
      if (doc.y + h + hObs > doc.page.height - 50) {
        doc.addPage()
        cabecalhoPagina()
        cabecalhoTabela()
      }
      const y = doc.y
      if (total) doc.rect(X0, y, LARG, h).fill('#e8ecf5')
      else if (indice % 2 === 1) doc.rect(X0, y, LARG, h + hObs).fill('#f7f8fb')
      COLUNAS_PDF.forEach((c, i) => {
        const x = xDe(i)
        if (total && c.alinhar && c.alinhar !== 'right' && i > 0) return
        const v = pdfTexto(c.valor(l))
        if (c.grupo === 'sf') {
          const falta = l.sobraFalta !== null && l.sobraFalta < 0
          if (l.sobraFalta !== null) doc.rect(x + 1.5, y + 1, larg[i] - 1.5, h - 2).fill(falta ? COR.falta : COR.sobra)
          doc
            .fillColor(l.sobraFalta === null ? COR.apagado : falta ? COR.faltaTxt : COR.sobraTxt)
            .font('Helvetica-Bold')
            .fontSize(6.4)
            .text(v, x + 2, y + (h - 8) / 2, { width: larg[i] - 6, align: 'right', lineBreak: false })
          return
        }
        const numero = !c.alinhar || c.alinhar === 'right'
        const cor = c.vencido && v !== '-' && v !== '—' ? COR.vermelho : COR.texto
        doc.fillColor(cor).font(c.negrito || total ? 'Helvetica-Bold' : 'Helvetica').fontSize(numero ? 5.7 : 6)
        doc.text(v, x + (numero ? 1 : 2.5), y + 5, { width: larg[i] - (numero ? 3 : 5), align: c.alinhar ?? 'right' })
        if (i === 0 && !total) doc.font('Helvetica').fontSize(5.6).fillColor(COR.apagado).text(formatarDocumento(l.documento), x + 2.5, doc.y + 0.5, { width: larg[i] - 5 })
      })
      if (obs.length) {
        let yy = y + h
        doc.font('Helvetica-Oblique').fontSize(6).fillColor(COR.apagado)
        for (const t of obs) {
          doc.text(`• ${t}`, X0 + 6, yy, { width: LARG - 12 })
          yy = doc.y + 2.5
        }
      }
      doc.moveTo(X0, y + h + hObs).lineTo(X0 + LARG, y + h + hObs).strokeColor(COR.linha).lineWidth(0.5).stroke()
      doc.y = y + h + hObs + 0.5
    }

    cabecalhoPagina()
    cabecalhoTabela()
    p.linhas.forEach((l, i) => desenharLinha(l, i, false))
    if (p.linhas.length > 1) desenharLinha(linhaTotal(p.linhas), 0, true)
    if (p.naoEncontrados.length) {
      doc.moveDown(0.6).font('Helvetica-Bold').fontSize(7).fillColor(COR.vermelho).text(pdfTexto(`Não encontrados no Bitfin (mapa não calculado): ${p.naoEncontrados.join(', ')}`), X0, undefined, { width: LARG })
    }

    // Rodapé de todas as páginas (fora da margem: não abre página nova).
    const paginas = doc.bufferedPageRange()
    for (let i = 0; i < paginas.count; i++) {
      doc.switchToPage(paginas.start + i)
      doc.page.margins.bottom = 0
      const yR = doc.page.height - 44
      doc.font('Helvetica').fontSize(5.8).fillColor(COR.apagado).text(FORMULA, X0, yR, { width: LARG })
      doc.fontSize(6).fillColor(COR.marinho).text('Monitoramento Everblue · documento interno e confidencial', X0, doc.page.height - 24, { width: LARG / 2, lineBreak: false })
      doc.text(`Página ${i + 1} de ${paginas.count}`, X0 + LARG / 2, doc.page.height - 24, { width: LARG / 2, align: 'right', lineBreak: false })
    }
    doc.end()
  })
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const moeda = (v: number | null) => (v === null ? '—' : formatarMoeda(v))

/** Corpo do e-mail: resumo por cedente; o detalhe completo vai no PDF anexo. */
export function htmlMapa(p: { linhas: LinhaMapaGarantia[]; naoEncontrados: string[]; fotoEm: string; aprovadoPor: string; destinatario: string }): string {
  const cel = 'padding:6px 8px;border:1px solid #d0d5e2;font-size:12px;text-align:right;white-space:nowrap'
  const cab = ['Cedente', 'Gerente / Assistente', 'Exigibilidade', 'Cob. vinculada', 'Garantias válidas', 'Garantia total', 'Sobra e falta']
    .map((t, i) => `<th style="padding:6px 8px;border:1px solid #d0d5e2;background:#0b1d4a;color:#d4af6a;font-size:11px;text-align:${i < 2 ? 'left' : 'right'};white-space:nowrap">${t}</th>`)
    .join('')
  const corpo = p.linhas
    .map((l) => {
      const falta = l.sobraFalta !== null && l.sobraFalta < 0
      return `<tr><td style="${cel};text-align:left;white-space:normal"><strong>${esc(l.nome)}</strong><br><span style="color:#667085">${esc(formatarDocumento(l.documento))}</span></td>
<td style="${cel};text-align:left;white-space:normal">${esc(l.gerente ?? 'não cadastrado')}<br><span style="color:#667085">${esc(l.assistente ?? 'não cadastrado')}</span></td>
<td style="${cel}">${moeda(l.exigibilidade)}</td><td style="${cel}">${moeda(l.cobrancaVinculada)}</td><td style="${cel}">${moeda(l.garantiasValidas)}</td><td style="${cel}">${moeda(l.garantiaTotal)}</td>
<td style="${cel};font-weight:700;color:${l.sobraFalta === null ? '#667085' : falta ? '#9b1c1c' : '#0f5132'};background:${l.sobraFalta === null ? '#fff' : falta ? '#f8d4d4' : '#d7f0dc'}">${moeda(l.sobraFalta)}</td></tr>`
    })
    .join('')
  const naoEncontrados = p.naoEncontrados.length ? `<p style="color:#b42318;font-size:12px">Não encontrados no Bitfin (mapa não calculado): ${p.naoEncontrados.map(esc).join(', ')}</p>` : ''
  return `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#101828">
<p style="font-size:14px">Mapa de Garantias — posição do Bitfin de ${esc(p.fotoEm)}. Aprovado para envio por ${esc(p.aprovadoPor)}.</p>
${p.linhas.some((l) => l.divergencias.length > 0) ? '<p style="font-size:13px;color:#b42318;font-weight:700">Atenção: há valores a conferir — veja as observações no PDF anexo.</p>' : ''}
<div style="overflow-x:auto"><table style="border-collapse:collapse"><thead><tr>${cab}</tr></thead><tbody>${corpo}</tbody></table></div>
${naoEncontrados}
<p style="font-size:11px;color:#667085">O PDF anexo traz o mapa completo: garantia desconsiderada (lastro inconsistente, transação desconhecida e não concluída, prorrogados e vencidos pelo efeito vagão), conta gráfica e as observações de cada cedente.</p>
<p style="font-size:11px;color:#667085">Enviado pelo Monitoramento Everblue para ${esc(p.destinatario)}.</p>
</body></html>`
}

export function textoMapa(p: { linhas: LinhaMapaGarantia[]; fotoEm: string }): string {
  return [
    `Mapa de Garantias — posição do Bitfin de ${p.fotoEm}`,
    '',
    ...p.linhas.map((l) => `${l.nome} (${formatarDocumento(l.documento)}): garantia total ${moeda(l.garantiaTotal)} · exigibilidade ${moeda(l.exigibilidade)} · sobra/falta ${moeda(l.sobraFalta)}`),
  ].join('\n')
}
