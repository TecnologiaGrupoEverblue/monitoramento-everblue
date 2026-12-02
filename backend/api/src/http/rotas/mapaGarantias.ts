/**
 * Mapa de Garantias (/api/v1/mapa-garantias). Ver: leitor. Clientes, cópias,
 * campos manuais, exclusão de títulos, prévia, aprovação e envio: analista
 * (sempre na área de gestão: Administrador, Diretoria ou Gerente).
 * 1.7.0: sem envio automático — prévia → conferência → aprovação → fila.
 */
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { digitosDocumento, esquemaConfigMapaCliente, esquemaCopiaMapa, esquemaExclusaoTituloMapa, esquemaInclusaoMapa } from '@monitoramento/dominio'
import type { Dependencias } from '../../composicao'
import { exigirGestao } from '../autenticacao'
import { ErroHttp } from '../erros'
import { dataLocal } from '../../servicos/servicoFotoBitfin'

const documento = z
  .string()
  .trim()
  .transform((v) => digitosDocumento(v))
  .refine((v) => v.length === 14 || v.length === 11, 'Informe um CNPJ (14 dígitos) ou CPF (11 dígitos).')
const email = z.string().trim().toLowerCase().max(200).email('E-mail inválido.')

export async function rotasMapaGarantias(app: FastifyInstance, deps: Dependencias): Promise<void> {
  // Área de gestão (Administrador, Diretoria, Gerente na Intranet) + perfil interno.
  const leitor = { preHandler: exigirGestao(deps, 'leitor') }
  const analista = { preHandler: exigirGestao(deps, 'analista') }
  const { repos, servicos } = deps
  const auditar = (request: { ator: { id: string; email: string } | null }, acao: string, recursoId: string, detalhes: Record<string, unknown>) =>
    repos.auditoria.registrar({ acao, atorId: request.ator!.id, atorEmail: request.ator!.email, recursoTipo: 'mapa_garantias', recursoId, detalhes })

  app.get('/api/v1/mapa-garantias', leitor, async () => {
    const [calculado, clientes, copias, configs, previa] = await Promise.all([
      servicos.mapaGarantias.calcular(),
      repos.mapa.clientes(),
      repos.mapa.copias(),
      repos.mapa.configs(),
      repos.mapa.ultimaPrevia(),
    ])
    return { calculado, clientes, copias, configs: Object.fromEntries(configs), envioLigado: servicos.mapaGarantias.envioLigado, previa }
  })

  app.get('/api/v1/mapa-garantias/envios', leitor, () => repos.mapa.envios(100))

  app.post('/api/v1/mapa-garantias/clientes', analista, async (request, reply) => {
    const corpo = esquemaInclusaoMapa.parse(request.body)
    const r = await servicos.mapaGarantias.incluirCliente(corpo.documento, request.ator!.id)
    if (r.situacao === 'JA_EXISTIA') throw new ErroHttp(409, 'Este CPF/CNPJ já está no Mapa de Garantias.', 'ja_existe')
    if (r.situacao === 'NAO_ENCONTRADO') throw new ErroHttp(422, 'CPF/CNPJ não encontrado como cliente no Bitfin. Confira o número.', 'nao_encontrado_bitfin')
    await auditar(request, 'mapa.cliente_incluido', corpo.documento, { nome: r.nome })
    return reply.status(201).send({ documento: corpo.documento, nome: r.nome, aviso: r.aviso })
  })

  app.delete('/api/v1/mapa-garantias/clientes/:documento', analista, async (request, reply) => {
    const { documento: doc } = z.object({ documento }).parse(request.params)
    if (!(await repos.mapa.removerCliente(doc, request.ator!.id))) throw new ErroHttp(404, 'CNPJ não está no mapa.', 'nao_encontrado')
    await auditar(request, 'mapa.cliente_removido', doc, {})
    return reply.status(204).send()
  })

  app.put('/api/v1/mapa-garantias/clientes/:documento/config', analista, async (request, reply) => {
    const { documento: doc } = z.object({ documento }).parse(request.params)
    const corpo = esquemaConfigMapaCliente.parse(request.body)
    if (!(await repos.mapa.clientes()).some((c) => c.documento === doc)) throw new ErroHttp(404, 'CNPJ não está no mapa.', 'nao_encontrado')
    const anterior = (await repos.mapa.configs()).get(doc) ?? null
    const quem = request.ator!.nome
    const hoje = dataLocal()
    // Mantém autor e data do que não mudou; o que é novo leva quem salvou.
    const manter = <T extends { responsavel: string; data: string }>(antes: T | undefined, igual: boolean, novo: Omit<T, 'responsavel' | 'data'>) =>
      (igual && antes ? antes : { ...novo, responsavel: quem, data: hoje }) as T
    // A dedução não pode passar da cobrança vinculada (depois das exclusões) da última foto.
    if (corpo.deducaoCobranca) {
      const linha = (await servicos.mapaGarantias.calcular())?.linhas.find((l) => digitosDocumento(l.documento) === doc)
      const limite = linha ? Math.round((linha.cobrancaVinculadaBitfin - linha.titulosExcluidos.valor) * 100) / 100 : null
      if (limite !== null && corpo.deducaoCobranca.valor > limite + 0.005)
        throw new ErroHttp(422, `A dedução (R$ ${corpo.deducaoCobranca.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}) é maior que a cobrança vinculada deste cliente (R$ ${limite.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}).`, 'deducao_maior_que_cobranca')
    }
    const d = corpo.deducaoCobranca
    const config = {
      contasGraficas: corpo.contasGraficas,
      deducaoCobranca: d === null ? null : manter(anterior?.deducaoCobranca ?? undefined, anterior?.deducaoCobranca?.valor === d.valor && anterior?.deducaoCobranca?.justificativa === d.justificativa, d),
      concentracaoExcedida: corpo.concentracaoExcedida === null ? null : manter(anterior?.concentracaoExcedida ?? undefined, anterior?.concentracaoExcedida?.texto === corpo.concentracaoExcedida, { texto: corpo.concentracaoExcedida }),
      sacadoComRestricao: corpo.sacadoComRestricao === null ? null : manter(anterior?.sacadoComRestricao ?? undefined, anterior?.sacadoComRestricao?.texto === corpo.sacadoComRestricao, { texto: corpo.sacadoComRestricao }),
    }
    await repos.mapa.salvarConfig(doc, config, request.ator!.id)
    await auditar(request, 'mapa.config', doc, { anterior, novo: config })
    return reply.status(204).send()
  })

  app.post('/api/v1/mapa-garantias/copias', analista, async (request, reply) => {
    const corpo = esquemaCopiaMapa.parse(request.body)
    if ((await repos.mapa.incluirCopia(corpo.email, request.ator!.id)) === 'JA_EXISTIA') throw new ErroHttp(409, 'Este e-mail já recebe cópia.', 'ja_existe')
    await auditar(request, 'mapa.copia_incluida', corpo.email, {})
    return reply.status(201).send({ email: corpo.email })
  })

  app.delete('/api/v1/mapa-garantias/copias/:email', analista, async (request, reply) => {
    const { email: e } = z.object({ email }).parse(request.params)
    if (!(await repos.mapa.removerCopia(e, request.ator!.id))) throw new ErroHttp(404, 'E-mail não está na lista de cópias.', 'nao_encontrado')
    await auditar(request, 'mapa.copia_removida', e, {})
    return reply.status(204).send()
  })

  // ------------------------------------------------------------ títulos do cliente (1.7.0)

  const tituloParam = z.object({ documento, tituloId: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER) })

  app.get('/api/v1/mapa-garantias/clientes/:documento/titulos', leitor, async (request) => {
    const { documento: doc } = z.object({ documento }).parse(request.params)
    const r = await servicos.mapaGarantias.titulos(doc)
    if (!r) throw new ErroHttp(404, 'Cliente não encontrado na última foto do Bitfin.', 'nao_encontrado')
    return r
  })

  app.post('/api/v1/mapa-garantias/clientes/:documento/titulos/:tituloId/exclusao', analista, async (request, reply) => {
    const { documento: doc, tituloId } = tituloParam.parse(request.params)
    const { justificativa } = esquemaExclusaoTituloMapa.parse(request.body)
    const titulo = await servicos.mapaGarantias.excluirTitulo(doc, tituloId, justificativa, request.ator!.id)
    await auditar(request, 'mapa.titulo_excluido', doc, { tituloId, justificativa, saldo: titulo.saldo, vencimento: titulo.vencimento, situacao: titulo.situacao })
    return reply.status(201).send({ tituloId })
  })

  app.delete('/api/v1/mapa-garantias/clientes/:documento/titulos/:tituloId/exclusao', analista, async (request, reply) => {
    const { documento: doc, tituloId } = tituloParam.parse(request.params)
    const desfeita = await repos.mapa.desfazerExclusao(doc, tituloId)
    if (!desfeita) throw new ErroHttp(404, 'Este título não está excluído do cálculo.', 'nao_encontrado')
    await auditar(request, 'mapa.titulo_reincluido', doc, { tituloId, exclusaoDesfeita: desfeita })
    return reply.status(204).send()
  })

  // ------------------------------------------------------------ prévia, aprovação e envio (1.7.0)

  const solicitante = (request: { ator: { id: string; nome: string; email: string } | null }) => ({ id: request.ator!.id, nome: request.ator!.nome, email: request.ator!.email })
  const idPrevia = z.object({ id: z.string().uuid() })

  app.post('/api/v1/mapa-garantias/previas', { ...analista, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request, reply) => {
    const r = await servicos.mapaGarantias.gerarPrevia(solicitante(request))
    return reply.status(201).send(r)
  })

  app.get('/api/v1/mapa-garantias/previas/:id/pdf', leitor, async (request, reply) => {
    const { id } = idPrevia.parse(request.params)
    const { nome, conteudo } = await servicos.mapaGarantias.pdfPrevia(id)
    return reply.header('content-type', 'application/pdf').header('content-disposition', `inline; filename="${nome}"`).header('cache-control', 'no-store').send(conteudo)
  })

  app.post('/api/v1/mapa-garantias/previas/:id/aprovar', { ...analista, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request, reply) => {
    const { id } = idPrevia.parse(request.params)
    const r = await servicos.mapaGarantias.aprovarPrevia(id, solicitante(request))
    // 202: aprovado; os e-mails saem em segundo plano (andamento na tela).
    return reply.status(202).send(r)
  })

  app.post('/api/v1/mapa-garantias/previas/:id/descartar', analista, async (request, reply) => {
    const { id } = idPrevia.parse(request.params)
    await servicos.mapaGarantias.descartarPrevia(id, solicitante(request))
    return reply.status(204).send()
  })

  app.post('/api/v1/mapa-garantias/previas/:id/reenviar-falhas', { ...analista, config: { rateLimit: { max: 3, timeWindow: '1 minute' } } }, async (request) => {
    const { id } = idPrevia.parse(request.params)
    return servicos.mapaGarantias.reenviarFalhas(id, solicitante(request))
  })
}
