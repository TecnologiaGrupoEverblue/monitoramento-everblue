/**
 * Mapa de Garantias: calculado sobre a base lida na foto do Bitfin.
 *
 * 1.7.0 (ADR-028): o envio é MANUAL e aprovado. Gera-se a prévia (o mapa e os
 * destinatários ficam guardados), confere-se o PDF, aprova-se e os e-mails
 * saem por uma fila processada em segundo plano no servidor — a tela não
 * espera. O que é enviado é exatamente o que foi conferido: se o mapa mudar
 * depois da prévia (nova foto do Bitfin ou ajuste), a aprovação é recusada e
 * é preciso gerar outra prévia. Cada responsável (gerente, assistente e
 * superiores do cadastro do cliente no Bitfin) recebe os SEUS clientes; os
 * e-mails em cópia recebem todos.
 *
 * Fail-closed: a foto agendada que falha continua avisando as cópias. Envio
 * desligado ou com erro fica registrado como tal, nunca como enviado.
 */
import { createHash, randomUUID } from 'node:crypto'
import {
  CONFIG_MAPA_PADRAO,
  calcularMapaCliente,
  digitosDocumento,
  montarDestinatarios,
  titulosDoCliente,
  type DestinatarioMapa,
  type ExecucaoFoto,
  type LinhaMapaGarantia,
  type MapaCalculado,
  type TituloMapa,
} from '@monitoramento/dominio'
import type { ArmazenamentoArquivos } from '../infra/armazenamento'
import type { EnviadorEmail } from '../infra/email'
import type { LeitorBitfin } from '../infra/bitfin'
import type { ArquivoRepositorio } from '../repositorios/arquivoRepositorio'
import type { AuditoriaRepositorio } from '../repositorios/auditoriaRepositorio'
import type { ConteudoPreviaMapa, MapaRepositorio, PreviaGravada } from '../repositorios/mapaRepositorio'
import { htmlMapa, pdfMapa, textoMapa, type CarimboMapa } from './documentoMapa'
import { ErroNegocio } from './servicoComite'
import { dataLocal, USUARIO_AGENDADOR, type SolicitanteFoto } from './servicoFotoBitfin'

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
/** Datas do Bitfin são locais sem fuso: exibidas como estão. */
const quandoBitfin = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' }) : null)
/** Impressão do mapa calculado: muda se mudar qualquer valor, cliente ou ajuste. */
const impressaoDe = (m: Pick<MapaCalculado, 'fotoId' | 'linhas' | 'naoEncontrados'>) =>
  createHash('sha256').update(JSON.stringify({ fotoId: m.fotoId, linhas: m.linhas, naoEncontrados: m.naoEncontrados })).digest('hex')

export class ServicoMapaGarantias {
  constructor(
    private readonly mapa: MapaRepositorio,
    private readonly email: EnviadorEmail,
    private readonly armazenamento: ArmazenamentoArquivos,
    private readonly arquivos: ArquivoRepositorio,
    private readonly auditoria: AuditoriaRepositorio,
    private readonly log: { info: (o: object, m: string) => void; error: (o: object, m: string) => void } = { info: () => {}, error: () => {} },
    private readonly leitor: Pick<LeitorBitfin, 'configurado' | 'buscarNomes'> | null = null,
  ) {}

  /**
   * Inclui um cliente pelo CPF/CNPJ buscando o nome (razão social) no Bitfin
   * — uma consulta pontual, só leitura. Aproveita para preencher o nome de
   * quem ainda estiver sem. Bitfin respondeu e o documento não existe →
   * recusa (evita CNPJ digitado errado). Bitfin fora do ar ou não configurado
   * → inclui com o nome pendente (vem na próxima foto) e avisa.
   */
  async incluirCliente(documento: string, usuarioId: string): Promise<{ situacao: 'INCLUIDO' | 'JA_EXISTIA' | 'NAO_ENCONTRADO'; nome: string | null; aviso: string | null }> {
    const ativos = await this.mapa.clientes()
    if (ativos.some((c) => c.documento === documento)) return { situacao: 'JA_EXISTIA', nome: null, aviso: null }
    const semNome = ativos.filter((c) => !c.nome).map((c) => c.documento)
    let nomes: Map<string, string> | null = null
    let aviso: string | null = null
    if (!this.leitor?.configurado) {
      aviso = 'A conexão com o Bitfin ainda não está configurada: o nome aparece na primeira foto.'
    } else {
      try {
        // Prazos, fila e cancelamento real são do gateway do Bitfin (ADR-020).
        nomes = await this.leitor.buscarNomes([documento, ...semNome], { atorRef: usuarioId })
      } catch (erro) {
        this.log.error({ err: erro }, 'mapa: falha ao buscar o nome no Bitfin')
        aviso = 'Não foi possível consultar o Bitfin agora: o nome aparece na próxima foto.'
      }
    }
    if (nomes && !nomes.has(documento)) return { situacao: 'NAO_ENCONTRADO', nome: null, aviso: null }
    const nome = nomes?.get(documento) ?? null
    const r = await this.mapa.incluirCliente(documento, nome, usuarioId)
    for (const d of semNome) {
      const n = nomes?.get(d)
      if (n) await this.mapa.atualizarNome(d, n)
    }
    return { situacao: r, nome, aviso }
  }

  get envioLigado(): boolean {
    return this.email.ligado
  }

  /** Documentos que a foto deve ler para o mapa. */
  async documentos(): Promise<string[]> {
    return (await this.mapa.clientes()).map((c) => c.documento)
  }

  async calcular(fotoId?: string): Promise<MapaCalculado | null> {
    const [base, clientes, configs] = await Promise.all([this.mapa.fotoMapa(fotoId), this.mapa.clientes(), this.mapa.configs()])
    if (!base) return null
    const hoje = dataLocal(new Date(base.tiradaEm))
    const lidos = new Set(base.documentos.map(digitosDocumento))
    const porDoc = new Map(base.dados.clientes.map((c) => [digitosDocumento(c.documento), c]))
    const linhas: LinhaMapaGarantia[] = []
    const naoEncontrados: string[] = []
    const aguardandoFoto: string[] = []
    for (const c of clientes) {
      if (!lidos.has(c.documento)) {
        aguardandoFoto.push(c.documento)
        continue
      }
      const bitfin = porDoc.get(c.documento)
      if (!bitfin) {
        naoEncontrados.push(c.nome ? `${c.nome} (${c.documento})` : c.documento)
        continue
      }
      const l = calcularMapaCliente(base.dados, bitfin.clienteId, configs.get(c.documento) ?? CONFIG_MAPA_PADRAO, hoje)
      if (l) {
        linhas.push(l)
        if (c.nome !== l.nome) await this.mapa.atualizarNome(c.documento, l.nome)
      }
    }
    linhas.sort((a, b) => a.nome.localeCompare(b.nome))
    return { fotoId: base.fotoId, tiradaEm: base.tiradaEm, apuradoEm: base.apuradoEm, linhas, naoEncontrados, aguardandoFoto }
  }

  // ------------------------------------------------------------ títulos do cliente

  /** Títulos da Cobrança Vinculada do cliente na última foto, com a situação no cálculo. */
  async titulos(documento: string): Promise<{ fotoId: string; titulos: TituloMapa[] } | null> {
    const [base, configs] = await Promise.all([this.mapa.fotoMapa(), this.mapa.configs()])
    if (!base) return null
    const bitfin = base.dados.clientes.find((c) => digitosDocumento(c.documento) === documento)
    if (!bitfin) return null
    return { fotoId: base.fotoId, titulos: titulosDoCliente(base.dados, bitfin.clienteId, configs.get(documento) ?? CONFIG_MAPA_PADRAO, dataLocal(new Date(base.tiradaEm))) }
  }

  /** Tira um título do cálculo: só título em aberto da Cobrança Vinculada DESTE cliente na última foto. */
  async excluirTitulo(documento: string, tituloId: number, justificativa: string, usuarioId: string): Promise<TituloMapa> {
    const lista = await this.titulos(documento)
    const titulo = lista?.titulos.find((t) => t.tituloId === tituloId)
    if (!titulo) throw new ErroNegocio('Título não encontrado entre os títulos em aberto da Cobrança Vinculada deste cliente na última foto do Bitfin.', 404, 'titulo_nao_encontrado')
    if (!(await this.mapa.excluirTitulo(documento, tituloId, justificativa, usuarioId))) throw new ErroNegocio('Este título já está fora do cálculo.', 409, 'ja_excluido')
    return titulo
  }

  // ------------------------------------------------------------ prévia e aprovação

  /** Gera a prévia: calcula o mapa, guarda o PDF e o que foi conferido. */
  async gerarPrevia(solicitante: SolicitanteFoto): Promise<{ previaId: string; clientes: number; destinatarios: number }> {
    const mapa = await this.calcular()
    if (!mapa) throw new ErroNegocio('Nenhuma foto do Bitfin leu o Mapa de Garantias ainda. Inclua os clientes e tire uma foto.', 422, 'mapa_sem_foto')
    if (mapa.linhas.length === 0) throw new ErroNegocio('Nenhum cliente do mapa foi encontrado na foto do Bitfin.', 422, 'mapa_vazio')
    const destinatarios = montarDestinatarios(mapa.linhas, (await this.mapa.copias()).map((c) => c.email))
    if (destinatarios.length === 0) throw new ErroNegocio('Ninguém para receber: os clientes não têm gerente/assistente com e-mail no Bitfin e não há e-mails em cópia.', 422, 'mapa_sem_destinatario')
    const fotoEm = quando(mapa.tiradaEm)
    const apuradoEm = quandoBitfin(mapa.apuradoEm)
    const agora = new Date().toISOString()
    const pdf = await pdfMapa({ linhas: mapa.linhas, naoEncontrados: mapa.naoEncontrados, fotoEm, apuradoEm, carimbo: { modo: 'PREVIA', texto: `Gerada por ${solicitante.nome} em ${quando(agora)}` } })
    const loteRef = randomUUID()
    const arquivoId = await this.guardarPdf(pdf, solicitante.id, loteRef, mapa.fotoId, 'prévia')
    const conteudo: ConteudoPreviaMapa = { fotoId: mapa.fotoId, tiradaEm: mapa.tiradaEm, apuradoEm: mapa.apuradoEm, linhas: mapa.linhas, naoEncontrados: mapa.naoEncontrados, destinatarios }
    const previaId = await this.mapa.criarPrevia({ fotoId: mapa.fotoId, conteudo, impressao: impressaoDe(mapa), arquivoPreviaId: arquivoId, geradaPor: solicitante.id })
    if (!previaId) throw new ErroNegocio('Outra prévia acabou de ser gerada. Atualize a tela e confira a mais nova.', 409, 'previa_concorrente')
    await this.auditoria.registrar({
      acao: 'mapa.previa_gerada',
      atorId: solicitante.id,
      atorEmail: solicitante.email,
      recursoTipo: 'mapa_garantias',
      recursoId: previaId,
      detalhes: { fotoId: mapa.fotoId, clientes: mapa.linhas.length, destinatarios: destinatarios.length, arquivoId },
    })
    return { previaId, clientes: mapa.linhas.length, destinatarios: destinatarios.length }
  }

  private carimboAprovado(p: PreviaGravada): CarimboMapa {
    return { modo: 'APROVADO', texto: `Aprovado por ${p.decididaPorNome ?? '—'} em ${p.decididaEm ? quando(p.decididaEm) : '—'}` }
  }

  /** PDF da prévia (ou da versão aprovada) como foi guardado. */
  async pdfPrevia(id: string): Promise<{ nome: string; conteudo: Buffer }> {
    const p = await this.mapa.previa(id)
    if (!p) throw new ErroNegocio('Prévia não encontrada.', 404, 'nao_encontrado')
    const arquivoId = p.status === 'APROVADA' ? p.arquivoAprovadoId : p.arquivoPreviaId
    const arquivo = arquivoId ? await this.arquivos.porId(arquivoId) : null
    if (!arquivo) throw new ErroNegocio('O PDF desta prévia não está disponível.', 404, 'pdf_indisponivel')
    const { conteudo } = await this.armazenamento.ler(arquivo.chaveObjeto)
    const sufixo = p.status === 'APROVADA' ? 'aprovado' : 'previa'
    return { nome: `mapa-de-garantias-${dataLocal(new Date(p.geradaEm))}-${sufixo}.pdf`, conteudo }
  }

  /**
   * Aprova a prévia e põe os e-mails na fila. Recusa se o mapa mudou depois
   * da prévia (a prévia vira "substituída"): só sai o que foi conferido.
   */
  async aprovarPrevia(id: string, solicitante: SolicitanteFoto): Promise<{ loteId: string; destinatarios: number }> {
    const p = await this.mapa.previa(id)
    if (!p) throw new ErroNegocio('Prévia não encontrada.', 404, 'nao_encontrado')
    if (p.status !== 'AGUARDANDO') throw new ErroNegocio('Esta prévia não está mais aguardando aprovação. Gere uma nova prévia.', 409, 'previa_encerrada')
    const atual = await this.calcular()
    if (!atual || impressaoDe(atual) !== p.impressao) {
      await this.mapa.encerrarPrevia(id, 'SUBSTITUIDA', solicitante.id, 'O mapa mudou depois da prévia (nova foto do Bitfin ou ajuste).')
      throw new ErroNegocio('O mapa mudou depois desta prévia (nova foto do Bitfin ou ajuste em algum cliente). Gere uma nova prévia e confira antes de aprovar.', 409, 'previa_desatualizada')
    }
    const decididaEm = new Date().toISOString()
    const { conteudo } = p
    const pdf = await pdfMapa({
      linhas: conteudo.linhas,
      naoEncontrados: conteudo.naoEncontrados,
      fotoEm: quando(conteudo.tiradaEm),
      apuradoEm: quandoBitfin(conteudo.apuradoEm),
      carimbo: this.carimboAprovado({ ...p, decididaPorNome: solicitante.nome, decididaEm }),
    })
    const loteId = randomUUID()
    const arquivoId = await this.guardarPdf(pdf, solicitante.id, loteId, conteudo.fotoId, 'aprovado')
    if (!(await this.mapa.aprovarPrevia(id, solicitante.id, loteId, arquivoId, conteudo.destinatarios)))
      throw new ErroNegocio('Esta prévia não está mais aguardando aprovação. Gere uma nova prévia.', 409, 'previa_encerrada')
    await this.auditoria.registrar({
      acao: 'mapa.previa_aprovada',
      atorId: solicitante.id,
      atorEmail: solicitante.email,
      recursoTipo: 'mapa_garantias',
      recursoId: id,
      detalhes: { loteId, fotoId: conteudo.fotoId, destinatarios: conteudo.destinatarios.length, arquivoId, impressao: p.impressao },
    })
    this.log.info({ previaId: id, loteId, destinatarios: conteudo.destinatarios.length }, 'mapa_garantias_aprovado')
    void this.processarFila()
    return { loteId, destinatarios: conteudo.destinatarios.length }
  }

  async descartarPrevia(id: string, solicitante: SolicitanteFoto): Promise<void> {
    if (!(await this.mapa.encerrarPrevia(id, 'DESCARTADA', solicitante.id, 'Descartada na conferência.')))
      throw new ErroNegocio('Esta prévia não está mais aguardando aprovação.', 409, 'previa_encerrada')
    await this.auditoria.registrar({ acao: 'mapa.previa_descartada', atorId: solicitante.id, atorEmail: solicitante.email, recursoTipo: 'mapa_garantias', recursoId: id, detalhes: {} })
  }

  /** Reenviar só os e-mails que falharam (mesmo conteúdo aprovado). */
  async reenviarFalhas(id: string, solicitante: SolicitanteFoto): Promise<{ reenfileirados: number }> {
    const p = await this.mapa.previa(id)
    if (!p || p.status !== 'APROVADA') throw new ErroNegocio('Só dá para reenviar falhas de um envio aprovado.', 409, 'previa_nao_aprovada')
    const reenfileirados = await this.mapa.reenfileirarFalhas(id)
    await this.auditoria.registrar({ acao: 'mapa.reenvio_falhas', atorId: solicitante.id, atorEmail: solicitante.email, recursoTipo: 'mapa_garantias', recursoId: id, detalhes: { reenfileirados } })
    if (reenfileirados > 0) void this.processarFila()
    return { reenfileirados }
  }

  // ------------------------------------------------------------ fila (segundo plano)

  private processando: Promise<number> | null = null

  /**
   * Processa a fila até esvaziar. Uma execução por vez neste processo; entre
   * processos, cada item é reservado com SKIP LOCKED. Devolve quantos e-mails
   * foram tratados (exposto para os testes aguardarem).
   */
  processarFila(): Promise<number> {
    if (!this.processando) {
      this.processando = this.esvaziarFila().finally(() => {
        this.processando = null
      })
    }
    return this.processando
  }

  private async esvaziarFila(): Promise<number> {
    const previas = new Map<string, PreviaGravada | null>()
    let tratados = 0
    for (;;) {
      const item = await this.mapa.reservarItemFila()
      if (!item) return tratados
      try {
        if (!previas.has(item.previaId)) previas.set(item.previaId, await this.mapa.previa(item.previaId))
        const p = previas.get(item.previaId)
        if (!p) throw new Error('prévia do item não encontrada')
        const linhas = p.conteudo.linhas.filter((l) => item.clientes.includes(digitosDocumento(l.documento)))
        const destinatario: DestinatarioMapa = { email: item.destinatario, nome: null, papeis: item.papeis as DestinatarioMapa['papeis'], clientes: item.clientes }
        const r = await this.enviarPara(destinatario, linhas, item.papeis.includes('COPIA') ? p.conteudo.naoEncontrados : [], p)
        await this.mapa.registrarEnvio({
          loteId: item.loteId,
          fotoId: p.conteudo.fotoId,
          origem: 'MANUAL',
          solicitadoPor: p.decididaPor ?? USUARIO_AGENDADOR.id,
          destinatario: item.destinatario,
          papeis: item.papeis,
          clientes: item.clientes,
          status: r.status,
          mensagem: r.mensagem,
          arquivoId: p.arquivoAprovadoId,
          previaId: p.id,
        })
        await this.mapa.concluirItemFila(item.id, r.status)
        tratados += 1
      } catch (e) {
        // O item fica em PROCESSANDO e volta à fila na próxima verificação.
        this.log.error({ err: e, itemId: item.id }, 'mapa_garantias_fila_erro')
        return tratados
      }
    }
  }

  /** Itens que ficaram presos (servidor reiniciado no meio) voltam e a fila anda. */
  async verificarFila(): Promise<void> {
    try {
      await this.mapa.recolocarTravados(10)
      await this.processarFila()
    } catch (e) {
      this.log.error({ err: e }, 'mapa_garantias_fila_verificacao_erro')
    }
  }

  /** Foto agendada falhou: as cópias são avisadas (não há mapa com dado antigo). */
  async avisarFalhaDaFoto(execucao: ExecucaoFoto): Promise<void> {
    if ((await this.mapa.clientes()).length === 0) return
    await this.avisarFalha(execucao, `Foto do Bitfin falhou: ${execucao.mensagem ?? 'sem detalhe'}`)
  }

  private async avisarFalha(execucao: ExecucaoFoto, motivo: string): Promise<void> {
    const copias = (await this.mapa.copias()).map((c) => c.email)
    const loteId = randomUUID()
    for (const para of copias) {
      let status: 'ENVIADO' | 'FALHOU' | 'NAO_ENVIADO' = 'NAO_ENVIADO'
      let mensagem = motivo
      if (this.email.ligado) {
        try {
          await this.email.enviar({
            para: [para],
            assunto: 'Foto do Bitfin falhou — Mapa de Garantias sem posição nova',
            html: `<p>A foto agendada do Bitfin de ${quando(execucao.iniciadoEm)} <strong>não foi concluída</strong>. O Mapa de Garantias continua com a posição anterior: não gere nem aprove prévia até a próxima foto.</p><p>Motivo: ${motivo.replace(/[<>&]/g, '')}</p><p>Confira em Monitoramento → Foto do Bitfin.</p>`,
            texto: `A foto agendada do Bitfin não foi concluída. Motivo: ${motivo}`,
            anexos: [],
          })
          status = 'ENVIADO'
          mensagem = 'Aviso de foto com falha entregue às cópias.'
        } catch (e) {
          status = 'FALHOU'
          mensagem = `Aviso de falha não enviado: ${(e as Error).message}`.slice(0, 1000)
        }
      }
      await this.mapa.registrarEnvio({ loteId, fotoId: execucao.id, origem: 'AGENDADO', solicitadoPor: USUARIO_AGENDADOR.id, destinatario: para, papeis: ['COPIA'], clientes: [], status, mensagem, arquivoId: null })
    }
  }

  private async enviarPara(d: DestinatarioMapa, linhas: LinhaMapaGarantia[], naoEncontrados: string[], p: PreviaGravada) {
    if (!this.email.ligado) return { status: 'NAO_ENVIADO' as const, mensagem: 'Envio de e-mail não configurado no servidor.' }
    if (linhas.length === 0 && naoEncontrados.length === 0) return { status: 'NAO_ENVIADO' as const, mensagem: 'Nenhum cliente deste destinatário na prévia aprovada.' }
    try {
      const fotoEm = quando(p.conteudo.tiradaEm)
      const pdf = await pdfMapa({ linhas, naoEncontrados, fotoEm, apuradoEm: quandoBitfin(p.conteudo.apuradoEm), carimbo: this.carimboAprovado(p) })
      await this.email.enviar({
        para: [d.email],
        assunto: `Mapa de Garantias — ${fotoEm.slice(0, 10)}${linhas.length === 1 ? ` — ${linhas[0].nome}` : ` — ${linhas.length} clientes`}`,
        html: htmlMapa({ linhas, naoEncontrados, fotoEm, aprovadoPor: p.decididaPorNome ?? '—', destinatario: d.email }),
        texto: textoMapa({ linhas, fotoEm }),
        anexos: [{ nome: `mapa-de-garantias-${fotoEm.slice(0, 10).split('/').reverse().join('-')}.pdf`, conteudo: pdf, tipo: 'application/pdf' }],
      })
      return { status: 'ENVIADO' as const, mensagem: null }
    } catch (e) {
      // Sem o e-mail do destinatário no log (dado pessoal): ele fica no registro do envio.
      this.log.error({ err: e }, 'mapa_garantias_envio_falhou')
      return { status: 'FALHOU' as const, mensagem: (e as Error).message.slice(0, 1000) }
    }
  }

  private async guardarPdf(pdf: Buffer, usuarioId: string, referencia: string, fotoId: string, tipo: 'prévia' | 'aprovado'): Promise<string> {
    const id = randomUUID()
    const agora = new Date()
    const chave = `processados/mapa-garantias/${agora.getUTCFullYear()}/${String(agora.getUTCMonth() + 1).padStart(2, '0')}/${id}.pdf`
    const sha256 = createHash('sha256').update(pdf).digest('hex')
    const { idVersao } = await this.armazenamento.gravar(chave, pdf, 'application/pdf', { sha256, 'mapa-referencia': referencia })
    await this.arquivos.registrar({
      id,
      finalidade: 'processado',
      categoria: 'mapa-garantias',
      chaveObjeto: chave,
      idVersaoMinio: idVersao,
      nomeOriginal: `mapa-de-garantias-${dataLocal(agora)}-${tipo === 'prévia' ? 'previa' : 'aprovado'}.pdf`,
      mime: 'application/pdf',
      tamanhoBytes: pdf.length,
      sha256,
      criadoPor: usuarioId,
      descricao: `Mapa de Garantias — ${tipo} (foto ${fotoId})`,
      recursoTipo: 'mapa_garantias',
      recursoId: referencia,
    })
    return id
  }
}

/** Verificação periódica da fila do mapa (itens presos voltam; a fila anda). */
export class FilaMapaGarantias {
  private timer: NodeJS.Timeout | null = null
  constructor(
    private readonly servico: Pick<ServicoMapaGarantias, 'verificarFila'>,
    private readonly intervaloMs = 30_000,
  ) {}

  iniciar(): void {
    if (this.timer) return
    this.timer = setInterval(() => void this.servico.verificarFila(), this.intervaloMs)
    this.timer.unref()
    void this.servico.verificarFila()
  }

  parar(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }
}
