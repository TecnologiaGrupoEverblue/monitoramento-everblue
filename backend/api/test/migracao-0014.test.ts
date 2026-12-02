/** 0014 (ADR-027): posição gravada por foto vai para a data da cópia, com
 * classificação, pareceres e restritivos; original no histórico; data com ata
 * e conflito não se mexem. */
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { comporDependencias } from '../src/composicao'
import { ArmazenamentoMemoria } from '../src/infra/armazenamento'
import { criarBanco } from '../src/infra/banco'
import { executarBootstrap } from '../src/infra/bootstrap'
import { aplicarMigracoes } from '../src/infra/migrador'
import type { LeitorBitfin } from '../src/infra/bitfin'
import { FonteFotoNenhuma } from '../src/identidade/fontesFoto'
import { configTeste } from './apoio'
import { URL_TESTE, temBanco } from './banco'
import { dadosFotoExemplo } from './fixtures/fotoBitfin'

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../database/migrations')

describe.skipIf(!temBanco)('migração 0014 — posição na data da cópia', () => {
  it('move 02/11 → dia da cópia (com pareceres e restritivos), guarda a original e respeita ata', async () => {
    const banco = criarBanco(URL_TESTE!, 3)
    const antigas = mkdtempSync(path.join(tmpdir(), 'mig14-'))
    try {
      await banco.pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
      for (const f of readdirSync(DIR).filter((f) => f < '0014')) cpSync(path.join(DIR, f), path.join(antigas, f))
      await aplicarMigracoes(banco.pool, antigas)
      await executarBootstrap(banco.pool, new ArmazenamentoMemoria(), () => {})
      const leitor: LeitorBitfin = {
        configurado: true,
        ler: async () => ({ dados: structuredClone(dadosFotoExemplo), tempoMs: {} }),
        testar: async () => ({ servidorAgora: '', banco: '' }),
        buscarNomes: async () => new Map(),
      }
      const deps = comporDependencias(configTeste({ DIRETORIO_URL: '', DIRETORIO_INTEGRATION_SECRET: '', IMPORTACAO_PLANILHA_HABILITADA: 'false' }), {
        banco,
        armazenamento: new ArmazenamentoMemoria(),
        fonteFoto: new FonteFotoNenhuma(),
        leitorBitfin: leitor,
      })
      const { rows } = await banco.pool.query(`INSERT INTO usuario (email, nome, perfil, origem) VALUES ('a@grupoeverblue.com.br', 'A', 'admin', 'local') RETURNING id`)
      const u = { id: String(rows[0].id), nome: 'A', email: 'a@grupoeverblue.com.br' }
      const f = await deps.servicos.fotoBitfin.executar(await deps.repos.fotos.iniciar({ origem: 'MANUAL', solicitadoPor: u.id, gravarPosicao: true, versaoRegras: 't' }), { origem: 'MANUAL', solicitante: u, gravarPosicao: true })
      // Reproduz o estado da produção: a posição ficou na data de um comitê sem
      // ata (02/11) e a cópia foi confirmada em 13/11 (10:55 UTC = 07:55 em Brasília).
      // Monta isso trocando a data de confirmação da importação (sem gatilho) e
      // gravando a posição em 02/11 pela sessão de substituição.
      const dia = f.semanaRef!
      await banco.transacao(async (tx) => {
        await tx.query(`SET LOCAL monitoramento.substituicao_posicao = 'on'`)
        await tx.query(`CREATE TEMP TABLE s ON COMMIT DROP AS SELECT * FROM snapshot_semanal`)
        await tx.query(`CREATE TEMP TABLE c ON COMMIT DROP AS SELECT * FROM classificacao_semanal`)
        await tx.query(`DELETE FROM classificacao_semanal`)
        await tx.query(`DELETE FROM snapshot_semanal`)
        await tx.query(`UPDATE s SET semana_ref = '2026-11-02'`)
        await tx.query(`UPDATE c SET semana_ref = '2026-11-02'`)
        await tx.query(`INSERT INTO snapshot_semanal SELECT * FROM s`)
        await tx.query(`INSERT INTO classificacao_semanal SELECT * FROM c`)
      })
      await banco.pool.query(`UPDATE importacao SET semana_ref = '2026-11-02', confirmado_em = '2026-11-13T10:55:00Z' WHERE id = $1`, [f.importacaoId])
      await banco.pool.query(`UPDATE foto_execucao SET semana_ref = '2026-11-02' WHERE id = $1`, [f.id])
      const clientes = (await banco.pool.query(`SELECT cliente_id FROM snapshot_semanal ORDER BY cliente_id`)).rows.map((r) => r.cliente_id as string)
      expect(clientes).toHaveLength(3)
      const [c1, c2, c3] = clientes
      await banco.pool.query(`INSERT INTO checklist_analise (id, cliente_id, semana_ref, item, gravidade, parecer, atualizado_em, atualizado_por) VALUES ('k1', $1, '2026-11-02', 'RISCO_MENSAL', 'AMARELO', 'Parecer', now(), 'A')`, [c1])
      await banco.pool.query(`INSERT INTO restritivo_semanal (id, cliente_id, semana_ref, tipo, quantidade, valor, origem, registrado_por) VALUES ('r1', $1, '2026-11-02', 'PEFIN', 2, 100, 'MANUAL', 'A')`, [c1])
      // Conflito: c3 já tem posição em 13/11 (vinda de outra importação) → não move.
      await banco.transacao(async (tx) => {
        await tx.query(`INSERT INTO snapshot_semanal SELECT (jsonb_populate_record(NULL::snapshot_semanal, to_jsonb(s) || jsonb_build_object('id', 'snp_conflito', 'semana_ref', '2026-11-13'::date, 'importacao_id', NULL))).* FROM snapshot_semanal s WHERE cliente_id = $1`, [c3])
      })

      const r = await aplicarMigracoes(banco.pool, DIR)
      expect(r.aplicadas).toEqual(['0014_posicao_na_data_da_copia.sql', '0015_mapa_aprovacao_e_ajustes.sql'])

      const pos = (await banco.pool.query(`SELECT cliente_id, semana_ref::text AS d FROM snapshot_semanal ORDER BY cliente_id, d`)).rows
      expect(pos).toEqual([
        { cliente_id: c1, d: '2026-11-13' },
        { cliente_id: c2, d: '2026-11-13' },
        { cliente_id: c3, d: '2026-11-02' },
        { cliente_id: c3, d: '2026-11-13' },
      ])
      expect((await banco.pool.query(`SELECT count(*)::int AS n FROM classificacao_semanal WHERE semana_ref = '2026-11-13'`)).rows[0].n).toBe(2)
      expect((await banco.pool.query(`SELECT semana_ref::text AS d FROM checklist_analise WHERE id = 'k1'`)).rows[0].d).toBe('2026-11-13')
      expect((await banco.pool.query(`SELECT semana_ref::text AS d FROM restritivo_semanal WHERE id = 'r1'`)).rows[0].d).toBe('2026-11-13')
      expect((await banco.pool.query(`SELECT count(*)::int AS n FROM snapshot_semanal_substituido WHERE semana_ref = '2026-11-02'`)).rows[0].n).toBe(2)
      expect((await banco.pool.query(`SELECT semana_ref::text AS d FROM importacao WHERE id = $1`, [f.importacaoId])).rows[0].d).toBe('2026-11-13')
      expect((await banco.pool.query(`SELECT semana_ref::text AS d FROM foto_execucao WHERE id = $1`, [f.id])).rows[0].d).toBe('2026-11-13')
      const aud = (await banco.pool.query(`SELECT detalhes FROM auditoria WHERE acao = 'posicao.movida_para_data_da_copia'`)).rows[0].detalhes
      expect(aud.movidas).toBe(2)
      expect(aud.porData).toEqual({ '2026-11-02 -> 2026-11-13': 2 })
      expect(aud.conflitosNaoMovidos).toHaveLength(1)
      expect(dia).toBeTruthy()
      // Continua append-only fora da sessão.
      await expect(banco.pool.query(`DELETE FROM snapshot_semanal WHERE cliente_id = $1`, [c1])).rejects.toThrow(/append-only/)
      expect(readFileSync(path.join(DIR, '0014_posicao_na_data_da_copia.sql'), 'utf8')).toContain('ADR-027')
    } finally {
      rmSync(antigas, { recursive: true, force: true })
      await banco.encerrar()
    }
  })

  it('com ata no comitê de 02/11: nada se mexe', async () => {
    const banco = criarBanco(URL_TESTE!, 2)
    try {
      await banco.pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
      const r = await aplicarMigracoes(banco.pool, DIR)
      expect(r.aplicadas).toContain('0014_posicao_na_data_da_copia.sql')
      expect((await banco.pool.query(`SELECT (detalhes->>'movidas')::int AS n FROM auditoria WHERE acao = 'posicao.movida_para_data_da_copia'`)).rows[0].n).toBe(0)
    } finally {
      await banco.encerrar()
    }
  })
})
