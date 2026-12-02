/** Mapa de Garantias contra PostgreSQL real: base lida na foto, cálculo,
 * destinatários, PDF, aviso de falha e rotas. 1.7.0: sem envio automático —
 * prévia, aprovação e fila em segundo plano; dedução da cobrança vinculada e
 * exclusão de títulos. */
import { describe, expect, it } from 'vitest'
import type { DadosFotoBitfin, DadosMapaBitfin } from '@monitoramento/dominio'
import { comporDependencias } from '../src/composicao'
import { ArmazenamentoMemoria } from '../src/infra/armazenamento'
import type { LeitorBitfin } from '../src/infra/bitfin'
import type { EnviadorEmail, MensagemEmail } from '../src/infra/email'
import { CONSULTAS_FOTO, consultasMapa, documentoBitfin } from '../src/infra/bitfinConsultas'
import { FonteFotoNenhuma } from '../src/identidade/fontesFoto'
import { construirServidor } from '../src/http/servidor'
import { USUARIO_AGENDADOR } from '../src/servicos/servicoFotoBitfin'
import { configTeste } from './apoio'
import { bancoLimpo, temBanco } from './banco'
import { dadosFotoExemplo, dadosMapaExemplo } from './fixtures/fotoBitfin'

class EmailFalso implements EnviadorEmail {
  ligado = true
  descricao = 'falso'
  enviados: MensagemEmail[] = []
  falharPara = new Set<string>()
  async enviar(m: MensagemEmail) {
    if (m.para.some((p) => this.falharPara.has(p))) throw new Error('caixa cheia')
    this.enviados.push(m)
  }
}

async function preparar(opcoes: { falharLeitura?: () => boolean; emailLigado?: boolean } = {}) {
  const banco = await bancoLimpo()
  const email = new EmailFalso()
  email.ligado = opcoes.emailLigado ?? true
  const leitor: LeitorBitfin = {
    configurado: true,
    async ler(o?: { documentosMapa?: string[] }) {
      if (opcoes.falharLeitura?.()) throw new Error('Bitfin fora do ar')
      const docs = new Set((o?.documentosMapa ?? []).map((d) => documentoBitfin(d)))
      const mapa: DadosMapaBitfin | undefined = docs.size
        ? { ...structuredClone(dadosMapaExemplo), clientes: dadosMapaExemplo.clientes.filter((c) => docs.has(documentoBitfin(c.documento))) }
        : undefined
      return { dados: structuredClone(dadosFotoExemplo) as DadosFotoBitfin, mapa, tempoMs: {} }
    },
    async testar() {
      return { servidorAgora: '', banco: '' }
    },
    async buscarNomes(documentos: string[]) {
      if (opcoes.falharLeitura?.()) throw new Error('Bitfin fora do ar')
      const m = new Map<string, string>()
      for (const d of documentos) {
        const c = dadosMapaExemplo.clientes.find((x) => documentoBitfin(x.documento) === documentoBitfin(d))
        if (c) m.set(d, c.nome)
      }
      return m
    },
  }
  const deps = comporDependencias(configTeste({ DIRETORIO_URL: '', DIRETORIO_INTEGRATION_SECRET: '' }), { banco, armazenamento: new ArmazenamentoMemoria(), fonteFoto: new FonteFotoNenhuma(), leitorBitfin: leitor, email })
  const { rows } = await banco.pool.query(`INSERT INTO usuario (email, nome, perfil, origem) VALUES ('esp@grupoeverblue.com.br', 'Especialista', 'admin', 'local') RETURNING id`)
  const u = { id: String(rows[0].id), nome: 'Especialista', email: 'esp@grupoeverblue.com.br' }
  const agendada = async () => {
    const id = await deps.repos.fotos.iniciar({ origem: 'AGENDADA', solicitadoPor: USUARIO_AGENDADOR.id, gravarPosicao: false, versaoRegras: 't' })
    return deps.servicos.fotoBitfin.executar(id, { origem: 'AGENDADA', solicitante: USUARIO_AGENDADOR, gravarPosicao: false })
  }
  return { banco, deps, email, u, agendada }
}

describe('consultas do mapa', () => {
  it('documentos entram como parâmetro, nunca no texto; somente leitura', () => {
    const c = consultasMapa(3)
    expect(c.titulos).toContain('@d0, @d1, @d2')
    expect(c.titulos).not.toMatch(/[1-9]\d{10,}/)
    expect(documentoBitfin('93.894.954/0001-76')).toBe('093894954000176')
    expect(() => consultasMapa(0)).toThrow()
    // 1.7.0: TituloId (exclusão do título) e vencido da conta (coluna "Vencido" do PDF).
    expect(c.titulos).toContain('t.TituloId')
    expect(c.contas).toContain('cop.RiscoVencidoTotal')
    // Vencimentário sem a Cobrança Simples (não compõe o risco).
    expect(CONSULTAS_FOTO.aging).toContain('co.ProdutoId <> 5')
  })
})

describe.skipIf(!temBanco)('Mapa de Garantias (PostgreSQL real)', () => {
  it('foto agendada lê o mapa e NÃO envia; prévia → aprovação → fila: cada responsável os seus, cópias tudo', async () => {
    const { banco, deps, email, u, agendada } = await preparar()
    try {
      await deps.repos.mapa.incluirCliente('93894954000176', null, u.id)
      await deps.repos.mapa.incluirCliente('26054318000149', null, u.id)
      await deps.repos.mapa.incluirCliente('11111111000111', null, u.id) // não existe no Bitfin
      await deps.repos.mapa.incluirCopia('especialista@grupoeverblue.com.br', u.id)
      const f = await agendada()
      expect(f.status).toBe('CONCLUIDA')
      expect(email.enviados).toHaveLength(0) // 1.7.0: nada sai sem aprovação

      const m = (await deps.servicos.mapaGarantias.calcular())!
      expect(m.linhas.map((l) => l.nome)).toEqual(['Ddc Life Servicos de Escritorio Ltda', 'GF Pneus Comercial e Distribuidora Ltda'])
      expect(m.naoEncontrados).toEqual(['11111111000111'])
      const ddc = m.linhas[0]
      expect(ddc).toMatchObject({ exigibilidade: 189406.13, cobrancaVinculada: 278758.42, efeitoVagao: 16821.32, totalContasGraficas: 4286.78 })
      const gf = m.linhas[1]
      expect(gf).toMatchObject({ exigibilidade: 800000, efeitoVagao: 60000, totalManifesto: 16799.58, garantiasValidas: 883200.42 })

      const previa = await deps.servicos.mapaGarantias.gerarPrevia(u)
      expect(previa).toMatchObject({ clientes: 2, destinatarios: 4 })
      const pdfPrevia = await deps.servicos.mapaGarantias.pdfPrevia(previa.previaId)
      expect(pdfPrevia.conteudo.subarray(0, 4).toString()).toBe('%PDF')
      expect(pdfPrevia.nome).toMatch(/-previa\.pdf$/)
      expect((await deps.repos.mapa.ultimaPrevia())).toMatchObject({ status: 'AGUARDANDO', geradaPorNome: 'Especialista', clientes: 2, destinatarios: 4, fila: null })
      expect(email.enviados).toHaveLength(0)

      const r = await deps.servicos.mapaGarantias.aprovarPrevia(previa.previaId, u)
      expect(r.destinatarios).toBe(4)
      await deps.servicos.mapaGarantias.processarFila() // aguarda a fila que a aprovação já disparou
      expect(await deps.servicos.mapaGarantias.processarFila()).toBe(0) // nada sobrou
      const para = email.enviados.map((e) => e.para[0]).sort()
      expect(para).toEqual(['diretor@grupoeverblue.com.br', 'especialista@grupoeverblue.com.br', 'gerente.ddc@grupoeverblue.com.br', 'gerente.gf@grupoeverblue.com.br'])
      const gerenteGf = email.enviados.find((e) => e.para[0] === 'gerente.gf@grupoeverblue.com.br')!
      expect(gerenteGf.html).toContain('GF Pneus')
      expect(gerenteGf.html).not.toContain('Ddc Life')
      expect(gerenteGf.html).toContain('Aprovado para envio por Especialista')
      expect(gerenteGf.anexos[0].conteudo.subarray(0, 4).toString()).toBe('%PDF')
      const copia = email.enviados.find((e) => e.para[0] === 'especialista@grupoeverblue.com.br')!
      expect(copia.html).toContain('Ddc Life')
      expect(copia.html).toContain('Não encontrados no Bitfin')
      const envios = await deps.repos.mapa.envios()
      expect(envios.every((e) => e.status === 'ENVIADO' && e.origem === 'MANUAL')).toBe(true)
      expect(envios[0].arquivoId).not.toBeNull()
      expect(await deps.repos.mapa.ultimaPrevia()).toMatchObject({ status: 'APROVADA', decididaPorNome: 'Especialista', fila: { total: 4, pendentes: 0, enviados: 4, falhas: 0, naoEnviados: 0 } })
      expect((await deps.servicos.mapaGarantias.pdfPrevia(previa.previaId)).nome).toMatch(/-aprovado\.pdf$/)

      // A mesma prévia não é aprovada duas vezes; nova foto agendada não envia nada.
      await expect(deps.servicos.mapaGarantias.aprovarPrevia(previa.previaId, u)).rejects.toMatchObject({ codigo: 'previa_encerrada' })
      await banco.pool.query(`UPDATE foto_agendamento SET ultima_execucao_em = NULL`)
      await agendada()
      expect(email.enviados).toHaveLength(4)
      // registro de envio é append-only
      await expect(banco.pool.query(`DELETE FROM mapa_envio`)).rejects.toThrow(/append-only/)
      const { rows } = await banco.pool.query(`SELECT acao FROM auditoria WHERE recurso_tipo = 'mapa_garantias' ORDER BY id`)
      expect(rows.map((x) => x.acao)).toEqual(expect.arrayContaining(['mapa.previa_gerada', 'mapa.previa_aprovada']))
    } finally {
      await banco.encerrar()
    }
  })

  it('o mapa mudou depois da prévia: aprovação recusada e a prévia vira substituída; só uma aguardando por vez', async () => {
    const { banco, deps, email, u } = await preparar()
    try {
      await deps.repos.mapa.incluirCliente('93894954000176', null, u.id)
      await deps.servicos.fotoBitfin.executar(await deps.repos.fotos.iniciar({ origem: 'MANUAL', solicitadoPor: u.id, gravarPosicao: false, versaoRegras: 't' }), { origem: 'MANUAL', solicitante: u, gravarPosicao: false })
      const p1 = await deps.servicos.mapaGarantias.gerarPrevia(u)
      const p2 = await deps.servicos.mapaGarantias.gerarPrevia(u)
      const { rows } = await banco.pool.query(`SELECT id, status FROM mapa_previa ORDER BY gerada_em`)
      expect(rows.map((x) => x.status)).toEqual(['SUBSTITUIDA', 'AGUARDANDO'])
      await expect(deps.servicos.mapaGarantias.aprovarPrevia(p1.previaId, u)).rejects.toMatchObject({ codigo: 'previa_encerrada' })
      // Ajuste depois da prévia: o que foi conferido não é mais o mapa de agora.
      await deps.repos.mapa.excluirTitulo('93894954000176', 9002, 'Título em disputa judicial', u.id)
      await expect(deps.servicos.mapaGarantias.aprovarPrevia(p2.previaId, u)).rejects.toMatchObject({ codigo: 'previa_desatualizada', status: 409 })
      expect(await deps.repos.mapa.ultimaPrevia()).toMatchObject({ status: 'SUBSTITUIDA', motivo: expect.stringContaining('mudou') })
      expect(email.enviados).toHaveLength(0)
      // Descartar.
      const p3 = await deps.servicos.mapaGarantias.gerarPrevia(u)
      await deps.servicos.mapaGarantias.descartarPrevia(p3.previaId, u)
      expect(await deps.repos.mapa.ultimaPrevia()).toMatchObject({ status: 'DESCARTADA' })
      await expect(deps.servicos.mapaGarantias.descartarPrevia(p3.previaId, u)).rejects.toMatchObject({ codigo: 'previa_encerrada' })
    } finally {
      await banco.encerrar()
    }
  })

  it('foto agendada falhou: nada de mapa com dado velho e as cópias são avisadas', async () => {
    let falhar = false
    const { banco, deps, email, u, agendada } = await preparar({ falharLeitura: () => falhar })
    try {
      await deps.repos.mapa.incluirCliente('93894954000176', null, u.id)
      await deps.repos.mapa.incluirCopia('especialista@grupoeverblue.com.br', u.id)
      falhar = true
      const f = await agendada()
      expect(f.status).toBe('FALHOU')
      expect(email.enviados).toHaveLength(1)
      expect(email.enviados[0].assunto).toContain('Foto do Bitfin falhou')
      expect(await deps.servicos.mapaGarantias.calcular()).toBeNull()
      await expect(deps.servicos.mapaGarantias.gerarPrevia(u)).rejects.toMatchObject({ codigo: 'mapa_sem_foto' })
    } finally {
      await banco.encerrar()
    }
  })

  it('nenhum cliente do mapa no Bitfin: não há prévia', async () => {
    const { banco, deps, email, u, agendada } = await preparar()
    try {
      await deps.repos.mapa.incluirCliente('11111111000111', null, u.id)
      await deps.repos.mapa.incluirCopia('especialista@grupoeverblue.com.br', u.id)
      expect((await agendada()).status).toBe('CONCLUIDA')
      await expect(deps.servicos.mapaGarantias.gerarPrevia(u)).rejects.toMatchObject({ codigo: 'mapa_vazio' })
      expect(email.enviados).toHaveLength(0)
    } finally {
      await banco.encerrar()
    }
  })

  it('envio desligado ou com erro fica registrado como tal, nunca como enviado; reenviar só as falhas', async () => {
    const { banco, deps, email, u } = await preparar({ emailLigado: false })
    try {
      await deps.repos.mapa.incluirCliente('93894954000176', null, u.id)
      await deps.servicos.fotoBitfin.executar(await deps.repos.fotos.iniciar({ origem: 'MANUAL', solicitadoPor: u.id, gravarPosicao: false, versaoRegras: 't' }), { origem: 'MANUAL', solicitante: u, gravarPosicao: false })
      const p = await deps.servicos.mapaGarantias.gerarPrevia(u)
      await deps.servicos.mapaGarantias.aprovarPrevia(p.previaId, u)
      await deps.servicos.mapaGarantias.processarFila()
      expect((await deps.repos.mapa.envios()).map((e) => e.status)).toEqual(['NAO_ENVIADO', 'NAO_ENVIADO'])

      email.ligado = true
      email.falharPara.add('diretor@grupoeverblue.com.br')
      const p2 = await deps.servicos.mapaGarantias.gerarPrevia(u)
      await deps.servicos.mapaGarantias.aprovarPrevia(p2.previaId, u)
      await deps.servicos.mapaGarantias.processarFila()
      expect((await deps.repos.mapa.ultimaPrevia())!.fila).toMatchObject({ total: 2, enviados: 1, falhas: 1, pendentes: 0 })
      email.falharPara.clear()
      expect(await deps.servicos.mapaGarantias.reenviarFalhas(p2.previaId, u)).toEqual({ reenfileirados: 1 })
      await deps.servicos.mapaGarantias.processarFila()
      expect((await deps.repos.mapa.ultimaPrevia())!.fila).toMatchObject({ total: 2, enviados: 2, falhas: 0 })
      expect(email.enviados.map((e) => e.para[0]).sort()).toEqual(['diretor@grupoeverblue.com.br', 'gerente.gf@grupoeverblue.com.br'])
    } finally {
      await banco.encerrar()
    }
  })

  it('item preso em PROCESSANDO (servidor reiniciado) volta para a fila e é enviado', async () => {
    const { banco, deps, email, u } = await preparar()
    try {
      await deps.repos.mapa.incluirCliente('93894954000176', null, u.id)
      await deps.servicos.fotoBitfin.executar(await deps.repos.fotos.iniciar({ origem: 'MANUAL', solicitadoPor: u.id, gravarPosicao: false, versaoRegras: 't' }), { origem: 'MANUAL', solicitante: u, gravarPosicao: false })
      const p = await deps.servicos.mapaGarantias.gerarPrevia(u)
      await deps.servicos.mapaGarantias.aprovarPrevia(p.previaId, u)
      await deps.servicos.mapaGarantias.processarFila()
      const antes = email.enviados.length
      await banco.pool.query(`UPDATE mapa_envio_fila SET status = 'PROCESSANDO', resultado = NULL, concluido_em = NULL, iniciado_em = now() - interval '1 hour' WHERE destinatario = 'diretor@grupoeverblue.com.br'`)
      await deps.servicos.mapaGarantias.verificarFila()
      expect(email.enviados.length).toBe(antes + 1)
      expect((await deps.repos.mapa.ultimaPrevia())!.fila).toMatchObject({ pendentes: 0 })
    } finally {
      await banco.encerrar()
    }
  })

  it('Bitfin fora do ar na inclusão: inclui com o nome pendente e avisa', async () => {
    const { banco, deps } = await preparar({ falharLeitura: () => true })
    try {
      const { rows } = await banco.pool.query(`SELECT id FROM usuario WHERE email = 'esp@grupoeverblue.com.br'`)
      const r = await deps.servicos.mapaGarantias.incluirCliente('93894954000176', rows[0].id)
      expect(r).toMatchObject({ situacao: 'INCLUIDO', nome: null })
      expect(r.aviso).toMatch(/próxima foto/)
    } finally {
      await banco.encerrar()
    }
  })

  it('HTTP: incluir por CNPJ, dedução da cobrança vinculada, exclusão de título, prévia e aprovação', async () => {
    const { banco, deps, email } = await preparar()
    const app = await construirServidor(deps)
    try {
      const { rows } = await banco.pool.query(`SELECT id FROM usuario WHERE email = 'esp@grupoeverblue.com.br'`)
      const headers = { cookie: `emon_sessao=${await deps.sessao.emitir(rows[0].id)}`, origin: 'https://monitoramento.teste' }
      // Nome (razão social) vem do Bitfin na inclusão; quem estava sem nome é preenchido junto.
      await deps.repos.mapa.incluirCliente('26054318000149', null, rows[0].id)
      const inc = await app.inject({ method: 'POST', url: '/api/v1/mapa-garantias/clientes', payload: { documento: '93.894.954/0001-76' }, headers })
      expect(inc.statusCode).toBe(201)
      const nomeEsperado = dadosMapaExemplo.clientes.find((c) => documentoBitfin(c.documento) === documentoBitfin('93894954000176'))!.nome
      expect(inc.json()).toMatchObject({ documento: '93894954000176', nome: nomeEsperado, aviso: null })
      const lista = await deps.repos.mapa.clientes()
      expect(lista.find((c) => c.documento === '93894954000176')!.nome).toBe(nomeEsperado)
      expect(lista.find((c) => c.documento === '26054318000149')!.nome).toBeTruthy()
      // Não existe no Bitfin: recusa (CNPJ digitado errado não entra).
      const errado = await app.inject({ method: 'POST', url: '/api/v1/mapa-garantias/clientes', payload: { documento: '11.222.333/0001-81' }, headers })
      expect(errado.statusCode).toBe(422)
      expect(errado.json().codigo).toBe('nao_encontrado_bitfin')
      expect((await app.inject({ method: 'POST', url: '/api/v1/mapa-garantias/clientes', payload: { documento: '11.111.111/0001-11' }, headers })).statusCode).toBe(400)
      expect((await app.inject({ method: 'POST', url: '/api/v1/mapa-garantias/clientes', payload: { documento: '93894954000176' }, headers })).statusCode).toBe(409)
      expect((await app.inject({ method: 'POST', url: '/api/v1/mapa-garantias/clientes', payload: { documento: '123' }, headers })).statusCode).toBe(400)
      expect((await app.inject({ method: 'POST', url: '/api/v1/mapa-garantias/copias', payload: { email: 'Especialista@GrupoEverblue.com.br' }, headers })).statusCode).toBe(201)
      await deps.servicos.fotoBitfin.executar(await deps.repos.fotos.iniciar({ origem: 'MANUAL', solicitadoPor: rows[0].id, gravarPosicao: false, versaoRegras: 't' }), {
        origem: 'MANUAL',
        solicitante: { id: rows[0].id, nome: 'Especialista', email: 'esp@grupoeverblue.com.br' },
        gravarPosicao: false,
      })
      const url = '/api/v1/mapa-garantias/clientes/93894954000176'
      // Dedução da cobrança vinculada: com justificativa; maior que a cobrança vinculada é recusada.
      const cfgBase = { contasGraficas: null, concentracaoExcedida: 'Sacado X acima de 30%', sacadoComRestricao: null }
      const grande = await app.inject({ method: 'PUT', url: `${url}/config`, payload: { ...cfgBase, deducaoCobranca: { valor: 5_000_000, justificativa: 'Valor errado' } }, headers })
      expect(grande.statusCode).toBe(422)
      expect(grande.json().codigo).toBe('deducao_maior_que_cobranca')
      expect((await app.inject({ method: 'PUT', url: `${url}/config`, payload: { ...cfgBase, deducoes: [] , deducaoCobranca: null }, headers })).statusCode).toBe(400)
      const cfg = await app.inject({ method: 'PUT', url: `${url}/config`, payload: { ...cfgBase, deducaoCobranca: { valor: 9533.3, justificativa: 'Títulos já regularizados' } }, headers })
      expect(cfg.statusCode).toBe(204)

      // Títulos do cliente e exclusão (justificativa obrigatória; só título deste cliente).
      const titulos = (await app.inject({ method: 'GET', url: `${url}/titulos`, headers })).json()
      expect(titulos.titulos.map((t: { tituloId: number }) => t.tituloId).sort()).toEqual([9001, 9002, 9003])
      expect(titulos.titulos.find((t: { tituloId: number }) => t.tituloId === 9002)).toMatchObject({ situacao: 'MANIFESTO', manifesto: 'Transação desconhecida', excluido: null })
      expect((await app.inject({ method: 'POST', url: `${url}/titulos/9002/exclusao`, payload: { justificativa: 'x' }, headers })).statusCode).toBe(400)
      expect((await app.inject({ method: 'POST', url: `${url}/titulos/9004/exclusao`, payload: { justificativa: 'Título de outro cliente' }, headers })).statusCode).toBe(404)
      expect((await app.inject({ method: 'POST', url: `${url}/titulos/9002/exclusao`, payload: { justificativa: 'Duplicata contestada' }, headers })).statusCode).toBe(201)
      expect((await app.inject({ method: 'POST', url: `${url}/titulos/9002/exclusao`, payload: { justificativa: 'Duplicata contestada' }, headers })).statusCode).toBe(409)

      const tela = (await app.inject({ method: 'GET', url: '/api/v1/mapa-garantias', headers })).json()
      expect(tela.copias.map((c: { email: string }) => c.email)).toEqual(['especialista@grupoeverblue.com.br'])
      expect(tela.envioDiarioAtivo).toBeUndefined()
      const gf = tela.calculado.linhas.find((l: { documento: string }) => l.documento.replace(/\D/g, '').endsWith('93894954000176'))
      expect(gf).toMatchObject({
        cobrancaVinculadaBitfin: 960000,
        titulosExcluidos: { quantidade: 1, valor: 16799.58 },
        cobrancaVinculada: Math.round((960000 - 16799.58 - 9533.3) * 100) / 100,
        totalManifesto: 0,
        garantiasValidas: Math.round((883200.42 - 9533.3) * 100) / 100,
        gerente: expect.any(String),
      })
      expect(gf.deducaoCobranca).toMatchObject({ valor: 9533.3, responsavel: 'Especialista', justificativa: 'Títulos já regularizados' })
      expect(gf.concentracaoExcedida.texto).toBe('Sacado X acima de 30%')
      expect(tela.configs['93894954000176'].titulosExcluidos[0]).toMatchObject({ tituloId: 9002, justificativa: 'Duplicata contestada', responsavel: 'Especialista' })

      // Prévia → PDF → aprovação (202) → envio em segundo plano.
      const previa = await app.inject({ method: 'POST', url: '/api/v1/mapa-garantias/previas', headers })
      expect(previa.statusCode).toBe(201)
      const { previaId } = previa.json()
      const pdf = await app.inject({ method: 'GET', url: `/api/v1/mapa-garantias/previas/${previaId}/pdf`, headers })
      expect(pdf.headers['content-type']).toBe('application/pdf')
      expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF')
      expect((await app.inject({ method: 'GET', url: '/api/v1/mapa-garantias/previas/nao-e-uuid/pdf', headers })).statusCode).toBe(400)
      const aprov = await app.inject({ method: 'POST', url: `/api/v1/mapa-garantias/previas/${previaId}/aprovar`, headers })
      expect(aprov.statusCode).toBe(202)
      await deps.servicos.mapaGarantias.processarFila()
      expect(email.enviados.length).toBeGreaterThan(0)
      expect((await app.inject({ method: 'GET', url: '/api/v1/mapa-garantias', headers })).json().previa).toMatchObject({ status: 'APROVADA', fila: { pendentes: 0 } })
      // Rotas antigas não existem mais.
      expect((await app.inject({ method: 'POST', url: '/api/v1/mapa-garantias/enviar', headers })).statusCode).toBe(404)
      expect((await app.inject({ method: 'PUT', url: '/api/v1/mapa-garantias/envio-diario', payload: { ativo: true }, headers })).statusCode).toBe(404)

      // Desfazer a exclusão devolve o título ao cálculo.
      expect((await app.inject({ method: 'DELETE', url: `${url}/titulos/9002/exclusao`, headers })).statusCode).toBe(204)
      expect((await app.inject({ method: 'DELETE', url: `${url}/titulos/9002/exclusao`, headers })).statusCode).toBe(404)
      const acoes = (await banco.pool.query(`SELECT acao FROM auditoria WHERE recurso_tipo = 'mapa_garantias'`)).rows.map((x) => x.acao)
      expect(acoes).toEqual(expect.arrayContaining(['mapa.titulo_excluido', 'mapa.titulo_reincluido', 'mapa.config', 'mapa.previa_gerada', 'mapa.previa_aprovada']))
      expect((await app.inject({ method: 'DELETE', url, headers })).statusCode).toBe(204)
    } finally {
      await app.close()
      await banco.encerrar()
    }
  })
})
