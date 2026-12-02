/** Mapa de Garantias: clientes, cópias, configuração por cliente, base lida
 * em cada foto e registro de envios. */
import type { ClienteMapa, ConfigMapaCliente, CopiaMapa, DadosMapaBitfin, DestinatarioMapa, EnvioMapa, LinhaMapaGarantia, PreviaMapa, StatusPreviaMapa, TituloExcluidoMapa } from '@monitoramento/dominio'
import type { Executor } from '../infra/banco'

export type { ClienteMapa, CopiaMapa, EnvioMapa }

/** O que a prévia guarda: o mapa conferido e para quem vai. */
export interface ConteudoPreviaMapa {
  fotoId: string
  tiradaEm: string
  apuradoEm: string | null
  linhas: LinhaMapaGarantia[]
  naoEncontrados: string[]
  destinatarios: DestinatarioMapa[]
}

export interface PreviaGravada {
  id: string
  status: StatusPreviaMapa
  conteudo: ConteudoPreviaMapa
  impressao: string
  arquivoPreviaId: string | null
  arquivoAprovadoId: string | null
  geradaEm: string
  geradaPorNome: string | null
  decididaPor: string | null
  decididaPorNome: string | null
  decididaEm: string | null
}

export interface ItemFilaMapa {
  id: string
  previaId: string
  loteId: string
  destinatario: string
  papeis: string[]
  clientes: string[]
  tentativas: number
}

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v))

export class MapaRepositorio {
  constructor(private readonly db: Executor) {}

  async clientes(): Promise<ClienteMapa[]> {
    const { rows } = await this.db.query(
      `SELECT m.documento, m.nome, u.nome AS incluido_por, m.incluido_em FROM mapa_cliente m LEFT JOIN usuario u ON u.id = m.incluido_por WHERE m.ativo ORDER BY m.nome NULLS LAST, m.documento`,
    )
    return rows.map((l) => ({ documento: l.documento, nome: l.nome, incluidoPor: l.incluido_por, incluidoEm: iso(l.incluido_em) }))
  }

  /** Inclui (ou reativa) um cliente pelo documento (só dígitos). */
  async incluirCliente(documento: string, nome: string | null, usuarioId: string): Promise<'INCLUIDO' | 'JA_EXISTIA'> {
    const { rows } = await this.db.query(
      `INSERT INTO mapa_cliente (documento, nome, incluido_por) VALUES ($1, $2, $3)
       ON CONFLICT (documento) DO UPDATE SET ativo = TRUE, nome = COALESCE(EXCLUDED.nome, mapa_cliente.nome), incluido_por = EXCLUDED.incluido_por,
              incluido_em = now(), removido_por = NULL, removido_em = NULL
        WHERE NOT mapa_cliente.ativo
       RETURNING documento`,
      [documento, nome, usuarioId],
    )
    return rows.length > 0 ? 'INCLUIDO' : 'JA_EXISTIA'
  }

  async removerCliente(documento: string, usuarioId: string): Promise<boolean> {
    const { rowCount } = await this.db.query(`UPDATE mapa_cliente SET ativo = FALSE, removido_por = $2, removido_em = now() WHERE documento = $1 AND ativo`, [documento, usuarioId])
    return (rowCount ?? 0) > 0
  }

  async atualizarNome(documento: string, nome: string): Promise<void> {
    await this.db.query(`UPDATE mapa_cliente SET nome = $2 WHERE documento = $1 AND (nome IS DISTINCT FROM $2)`, [documento, nome])
  }

  async copias(): Promise<CopiaMapa[]> {
    const { rows } = await this.db.query(`SELECT c.email, u.nome AS incluido_por, c.incluido_em FROM mapa_copia c LEFT JOIN usuario u ON u.id = c.incluido_por WHERE c.ativo ORDER BY c.email`)
    return rows.map((l) => ({ email: l.email, incluidoPor: l.incluido_por, incluidoEm: iso(l.incluido_em) }))
  }

  async incluirCopia(email: string, usuarioId: string): Promise<'INCLUIDO' | 'JA_EXISTIA'> {
    const { rows } = await this.db.query(
      `INSERT INTO mapa_copia (email, incluido_por) VALUES ($1, $2)
       ON CONFLICT (email) DO UPDATE SET ativo = TRUE, incluido_por = EXCLUDED.incluido_por, incluido_em = now(), removido_por = NULL, removido_em = NULL
        WHERE NOT mapa_copia.ativo
       RETURNING email`,
      [email, usuarioId],
    )
    return rows.length > 0 ? 'INCLUIDO' : 'JA_EXISTIA'
  }

  async removerCopia(email: string, usuarioId: string): Promise<boolean> {
    const { rowCount } = await this.db.query(`UPDATE mapa_copia SET ativo = FALSE, removido_por = $2, removido_em = now() WHERE email = $1 AND ativo`, [email, usuarioId])
    return (rowCount ?? 0) > 0
  }

  async configs(): Promise<Map<string, ConfigMapaCliente>> {
    const [{ rows }, { rows: excl }] = await Promise.all([
      this.db.query(`SELECT documento, contas_graficas, deducao_cobranca, concentracao, restricao FROM mapa_config_cliente`),
      this.db.query(
        `SELECT e.documento, e.titulo_id, e.justificativa, u.nome AS excluido_por, e.excluido_em
           FROM mapa_titulo_excluido e LEFT JOIN usuario u ON u.id = e.excluido_por ORDER BY e.excluido_em`,
      ),
    ])
    const excluidos = new Map<string, TituloExcluidoMapa[]>()
    for (const l of excl) {
      const lista = excluidos.get(String(l.documento)) ?? []
      lista.push({ tituloId: Number(l.titulo_id), justificativa: l.justificativa, responsavel: l.excluido_por ?? '—', em: iso(l.excluido_em) })
      excluidos.set(String(l.documento), lista)
    }
    const mapa = new Map<string, ConfigMapaCliente>(
      rows.map((l) => [
        String(l.documento),
        {
          contasGraficas: l.contas_graficas ?? null,
          deducaoCobranca: l.deducao_cobranca ? { ...l.deducao_cobranca, valor: Number(l.deducao_cobranca.valor) } : null,
          titulosExcluidos: excluidos.get(String(l.documento)) ?? [],
          concentracaoExcedida: l.concentracao ?? null,
          sacadoComRestricao: l.restricao ?? null,
        },
      ]),
    )
    // Cliente só com títulos excluídos (sem outros ajustes salvos).
    for (const [doc, lista] of excluidos)
      if (!mapa.has(doc)) mapa.set(doc, { contasGraficas: null, deducaoCobranca: null, titulosExcluidos: lista, concentracaoExcedida: null, sacadoComRestricao: null })
    return mapa
  }

  async salvarConfig(documento: string, c: Omit<ConfigMapaCliente, 'titulosExcluidos'>, usuarioId: string): Promise<void> {
    await this.db.query(
      `INSERT INTO mapa_config_cliente (documento, contas_graficas, deducao_cobranca, concentracao, restricao, atualizado_por)
       VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6)
       ON CONFLICT (documento) DO UPDATE SET contas_graficas = EXCLUDED.contas_graficas, deducao_cobranca = EXCLUDED.deducao_cobranca, concentracao = EXCLUDED.concentracao,
              restricao = EXCLUDED.restricao, atualizado_por = EXCLUDED.atualizado_por, atualizado_em = now()`,
      [documento, c.contasGraficas, JSON.stringify(c.deducaoCobranca), JSON.stringify(c.concentracaoExcedida), JSON.stringify(c.sacadoComRestricao), usuarioId],
    )
  }

  /** Tira um título do cálculo do cliente. `false` = já estava excluído. */
  async excluirTitulo(documento: string, tituloId: number, justificativa: string, usuarioId: string): Promise<boolean> {
    const { rowCount } = await this.db.query(
      `INSERT INTO mapa_titulo_excluido (documento, titulo_id, justificativa, excluido_por) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
      [documento, tituloId, justificativa, usuarioId],
    )
    return (rowCount ?? 0) > 0
  }

  /** Devolve o título ao cálculo. Retorna a exclusão desfeita (para a auditoria). */
  async desfazerExclusao(documento: string, tituloId: number): Promise<{ justificativa: string; excluidoEm: string } | null> {
    const { rows } = await this.db.query(`DELETE FROM mapa_titulo_excluido WHERE documento = $1 AND titulo_id = $2 RETURNING justificativa, excluido_em`, [documento, tituloId])
    return rows[0] ? { justificativa: rows[0].justificativa, excluidoEm: iso(rows[0].excluido_em) } : null
  }

  async gravarFotoMapa(fotoId: string, documentos: string[], dados: DadosMapaBitfin): Promise<void> {
    await this.db.query(`INSERT INTO foto_mapa (foto_id, documentos, dados) VALUES ($1, $2, $3::jsonb)`, [fotoId, documentos, JSON.stringify(dados)])
  }

  /** Base do mapa de uma foto (ou da última foto que leu o mapa). */
  async fotoMapa(fotoId?: string): Promise<{ fotoId: string; tiradaEm: string; apuradoEm: string | null; documentos: string[]; dados: DadosMapaBitfin } | null> {
    const { rows } = await this.db.query(
      `SELECT fm.foto_id, f.iniciado_em, f.bitfin_apurado_em, fm.documentos, fm.dados
         FROM foto_mapa fm JOIN foto_execucao f ON f.id = fm.foto_id
        WHERE ($1::uuid IS NULL OR fm.foto_id = $1::uuid)
        ORDER BY f.iniciado_em DESC LIMIT 1`,
      [fotoId ?? null],
    )
    const l = rows[0]
    if (!l) return null
    return { fotoId: String(l.foto_id), tiradaEm: iso(l.iniciado_em), apuradoEm: l.bitfin_apurado_em ? iso(l.bitfin_apurado_em) : null, documentos: l.documentos, dados: l.dados }
  }

  async registrarEnvio(e: Omit<EnvioMapa, 'id' | 'em' | 'solicitadoPorNome'> & { solicitadoPor: string; previaId?: string | null }): Promise<void> {
    await this.db.query(
      `INSERT INTO mapa_envio (lote_id, foto_id, origem, solicitado_por, destinatario, papeis, clientes, status, mensagem, arquivo_id, previa_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [e.loteId, e.fotoId, e.origem, e.solicitadoPor, e.destinatario, e.papeis, e.clientes, e.status, e.mensagem, e.arquivoId, e.previaId ?? null],
    )
  }

  async envios(limite = 100): Promise<EnvioMapa[]> {
    const { rows } = await this.db.query(
      `SELECT e.*, u.nome AS solicitado_por_nome FROM mapa_envio e LEFT JOIN usuario u ON u.id = e.solicitado_por ORDER BY e.em DESC LIMIT $1`,
      [Math.min(Math.max(limite, 1), 500)],
    )
    return rows.map((l) => ({
      id: l.id,
      loteId: l.lote_id,
      fotoId: l.foto_id,
      origem: l.origem,
      solicitadoPorNome: l.solicitado_por_nome,
      destinatario: l.destinatario,
      papeis: l.papeis,
      clientes: l.clientes,
      status: l.status,
      mensagem: l.mensagem,
      arquivoId: l.arquivo_id,
      em: iso(l.em),
    }))
  }

  // ---------------------------------------------------------------- prévia e fila (1.7.0)

  /** Grava a prévia; a que estava aguardando (se houver) vira SUBSTITUIDA.
   * Duas prévias geradas ao mesmo tempo: o índice único deixa só uma
   * aguardando e a outra recebe `null` (o chamador avisa). */
  async criarPrevia(p: { fotoId: string; conteudo: ConteudoPreviaMapa; impressao: string; arquivoPreviaId: string; geradaPor: string }): Promise<string | null> {
    await this.db.query(
      `UPDATE mapa_previa SET status = 'SUBSTITUIDA', decidida_por = $1, decidida_em = now(), motivo = 'Substituída por uma prévia mais nova.' WHERE status = 'AGUARDANDO'`,
      [p.geradaPor],
    )
    try {
      const { rows } = await this.db.query(
        `INSERT INTO mapa_previa (foto_id, status, conteudo, impressao, arquivo_previa_id, gerada_por) VALUES ($1, 'AGUARDANDO', $2::jsonb, $3, $4, $5) RETURNING id`,
        [p.fotoId, JSON.stringify(p.conteudo), p.impressao, p.arquivoPreviaId, p.geradaPor],
      )
      return String(rows[0].id)
    } catch (e) {
      if ((e as { code?: string }).code === '23505') return null
      throw e
    }
  }

  async previa(id: string): Promise<PreviaGravada | null> {
    const { rows } = await this.db.query(
      `SELECT p.id, p.status, p.conteudo, p.impressao, p.arquivo_previa_id, p.arquivo_aprovado_id, p.gerada_em, g.nome AS gerada_por_nome,
              p.decidida_por, u.nome AS decidida_por_nome, p.decidida_em
         FROM mapa_previa p LEFT JOIN usuario u ON u.id = p.decidida_por LEFT JOIN usuario g ON g.id = p.gerada_por WHERE p.id = $1`,
      [id],
    )
    const l = rows[0]
    if (!l) return null
    return {
      id: String(l.id),
      status: l.status,
      conteudo: l.conteudo,
      impressao: l.impressao,
      arquivoPreviaId: l.arquivo_previa_id,
      arquivoAprovadoId: l.arquivo_aprovado_id,
      geradaEm: iso(l.gerada_em),
      geradaPorNome: l.gerada_por_nome,
      decididaPor: l.decidida_por ? String(l.decidida_por) : null,
      decididaPorNome: l.decidida_por_nome,
      decididaEm: l.decidida_em ? iso(l.decidida_em) : null,
    }
  }

  /** Última prévia, com o andamento do envio. */
  async ultimaPrevia(): Promise<PreviaMapa | null> {
    const { rows } = await this.db.query(
      `SELECT p.id, p.foto_id, p.status, p.gerada_em, p.decidida_em, p.motivo, p.lote_id,
              g.nome AS gerada_por_nome, d.nome AS decidida_por_nome,
              jsonb_array_length(p.conteudo->'linhas') AS clientes, jsonb_array_length(p.conteudo->'destinatarios') AS destinatarios,
              f.total, f.pendentes, f.enviados, f.falhas, f.nao_enviados
         FROM mapa_previa p
         LEFT JOIN usuario g ON g.id = p.gerada_por
         LEFT JOIN usuario d ON d.id = p.decidida_por
         LEFT JOIN LATERAL (
           SELECT count(*)::int AS total,
                  count(*) FILTER (WHERE status <> 'CONCLUIDO')::int AS pendentes,
                  count(*) FILTER (WHERE resultado = 'ENVIADO')::int AS enviados,
                  count(*) FILTER (WHERE resultado = 'FALHOU')::int AS falhas,
                  count(*) FILTER (WHERE resultado = 'NAO_ENVIADO')::int AS nao_enviados
             FROM mapa_envio_fila WHERE previa_id = p.id) f ON TRUE
        ORDER BY p.gerada_em DESC LIMIT 1`,
    )
    const l = rows[0]
    if (!l) return null
    return {
      id: String(l.id),
      fotoId: String(l.foto_id),
      status: l.status,
      geradaPorNome: l.gerada_por_nome,
      geradaEm: iso(l.gerada_em),
      decididaPorNome: l.decidida_por_nome,
      decididaEm: l.decidida_em ? iso(l.decidida_em) : null,
      motivo: l.motivo,
      loteId: l.lote_id,
      clientes: Number(l.clientes),
      destinatarios: Number(l.destinatarios),
      fila: l.status === 'APROVADA' ? { total: l.total, pendentes: l.pendentes, enviados: l.enviados, falhas: l.falhas, naoEnviados: l.nao_enviados } : null,
    }
  }

  /** Aprova a prévia e põe cada destinatário na fila (uma única instrução:
   * ou aprova e enfileira tudo, ou nada). `false` = não estava aguardando. */
  async aprovarPrevia(id: string, usuarioId: string, loteId: string, arquivoAprovadoId: string, destinatarios: DestinatarioMapa[]): Promise<boolean> {
    const { rows } = await this.db.query(
      `WITH p AS (
         UPDATE mapa_previa SET status = 'APROVADA', decidida_por = $2, decidida_em = now(), lote_id = $3, arquivo_aprovado_id = $4
          WHERE id = $1 AND status = 'AGUARDANDO' RETURNING id, lote_id),
       f AS (
         INSERT INTO mapa_envio_fila (previa_id, lote_id, destinatario, papeis, clientes)
         SELECT p.id, p.lote_id, d.email, d.papeis, d.clientes
           FROM p CROSS JOIN jsonb_to_recordset($5::jsonb) AS d(email text, papeis text[], clientes text[]))
       SELECT count(*)::int AS n FROM p`,
      [id, usuarioId, loteId, arquivoAprovadoId, JSON.stringify(destinatarios)],
    )
    return Number(rows[0]?.n ?? 0) > 0
  }

  /** Descarta (ou marca como substituída) a prévia que aguardava. */
  async encerrarPrevia(id: string, status: 'DESCARTADA' | 'SUBSTITUIDA', usuarioId: string, motivo: string): Promise<boolean> {
    const { rowCount } = await this.db.query(
      `UPDATE mapa_previa SET status = $2, decidida_por = $3, decidida_em = now(), motivo = $4 WHERE id = $1 AND status = 'AGUARDANDO'`,
      [id, status, usuarioId, motivo],
    )
    return (rowCount ?? 0) > 0
  }

  /** Pega o próximo e-mail da fila (um processo por item: SKIP LOCKED). */
  async reservarItemFila(): Promise<ItemFilaMapa | null> {
    const { rows } = await this.db.query(
      `UPDATE mapa_envio_fila SET status = 'PROCESSANDO', iniciado_em = now(), tentativas = tentativas + 1
        WHERE id = (SELECT id FROM mapa_envio_fila WHERE status = 'PENDENTE' ORDER BY criado_em, destinatario FOR UPDATE SKIP LOCKED LIMIT 1)
        RETURNING id, previa_id, lote_id, destinatario, papeis, clientes, tentativas`,
    )
    const l = rows[0]
    return l ? { id: String(l.id), previaId: String(l.previa_id), loteId: String(l.lote_id), destinatario: l.destinatario, papeis: l.papeis, clientes: l.clientes, tentativas: l.tentativas } : null
  }

  async concluirItemFila(id: string, resultado: 'ENVIADO' | 'FALHOU' | 'NAO_ENVIADO'): Promise<void> {
    await this.db.query(`UPDATE mapa_envio_fila SET status = 'CONCLUIDO', resultado = $2, concluido_em = now() WHERE id = $1 AND status = 'PROCESSANDO'`, [id, resultado])
  }

  /** Itens presos em PROCESSANDO (servidor reiniciado no meio do envio) voltam à fila. */
  async recolocarTravados(minutos: number): Promise<number> {
    const { rowCount } = await this.db.query(
      `UPDATE mapa_envio_fila SET status = 'PENDENTE' WHERE status = 'PROCESSANDO' AND iniciado_em < now() - make_interval(mins => $1)`,
      [minutos],
    )
    return rowCount ?? 0
  }

  /** Reenviar só as falhas de um lote: novas linhas na fila do mesmo lote. */
  async reenfileirarFalhas(previaId: string): Promise<number> {
    const { rowCount } = await this.db.query(
      `UPDATE mapa_envio_fila SET status = 'PENDENTE', resultado = NULL, concluido_em = NULL, iniciado_em = NULL
        WHERE previa_id = $1 AND status = 'CONCLUIDO' AND resultado = 'FALHOU'`,
      [previaId],
    )
    return rowCount ?? 0
  }
}
