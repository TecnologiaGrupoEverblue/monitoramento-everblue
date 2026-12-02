/** 0015 (ADR-028): deduções manuais já lançadas passam para a dedução da
 * cobrança vinculada (soma, justificativas juntas, na auditoria); envio
 * diário desligado; tabelas de exclusão, prévia e fila. */
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { criarBanco } from '../src/infra/banco'
import { aplicarMigracoes } from '../src/infra/migrador'
import { MapaRepositorio } from '../src/repositorios/mapaRepositorio'
import { URL_TESTE, temBanco } from './banco'

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../database/migrations')

describe.skipIf(!temBanco)('migração 0015 — Mapa de Garantias 1.7.0', () => {
  it('soma as deduções manuais na dedução da cobrança vinculada, registra e desliga o envio diário', async () => {
    const banco = criarBanco(URL_TESTE!, 3)
    const antigas = mkdtempSync(path.join(tmpdir(), 'mig15-'))
    try {
      await banco.pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
      for (const f of readdirSync(DIR).filter((f) => f < '0015')) cpSync(path.join(DIR, f), path.join(antigas, f))
      await aplicarMigracoes(banco.pool, antigas)
      const { rows } = await banco.pool.query(`INSERT INTO usuario (email, nome, perfil, origem) VALUES ('a@grupoeverblue.com.br', 'A', 'admin', 'local') RETURNING id`)
      const u = String(rows[0].id)
      for (const doc of ['93894954000176', '26054318000149', '04707547000182']) await banco.pool.query(`INSERT INTO mapa_cliente (documento, incluido_por) VALUES ($1, $2)`, [doc, u])
      const deducoes = [
        { valor: 9533.3, justificativa: 'Títulos regularizados', responsavel: 'Juliano', data: '2026-10-29' },
        { valor: 466.7, justificativa: 'Abatimento combinado', responsavel: 'Ana', data: '2026-11-10' },
      ]
      await banco.pool.query(`INSERT INTO mapa_config_cliente (documento, deducoes, atualizado_por) VALUES ('93894954000176', $1::jsonb, $2), ('26054318000149', '[]'::jsonb, $2)`, [JSON.stringify(deducoes), u])
      expect((await banco.pool.query(`SELECT ativo FROM mapa_agendamento`)).rows[0].ativo).toBe(true)

      const r = await aplicarMigracoes(banco.pool, DIR)
      expect(r.aplicadas).toContain('0015_mapa_aprovacao_e_ajustes.sql')

      const configs = await new MapaRepositorio(banco.pool).configs()
      expect(configs.get('93894954000176')!.deducaoCobranca).toEqual({ valor: 10000, justificativa: 'Títulos regularizados · Abatimento combinado', responsavel: 'Ana, Juliano', data: '2026-11-10' })
      expect(configs.get('26054318000149')!.deducaoCobranca).toBeNull()
      expect(configs.get('93894954000176')!.titulosExcluidos).toEqual([])
      // O histórico das deduções manuais continua na coluna antiga e na auditoria.
      expect((await banco.pool.query(`SELECT deducoes FROM mapa_config_cliente WHERE documento = '93894954000176'`)).rows[0].deducoes).toHaveLength(2)
      const aud = (await banco.pool.query(`SELECT detalhes FROM auditoria WHERE acao = 'mapa.deducoes_migradas'`)).rows
      expect(aud).toHaveLength(1)
      expect(aud[0].detalhes.clientes).toBe(1)
      expect((await banco.pool.query(`SELECT ativo FROM mapa_agendamento`)).rows[0].ativo).toBe(false)
      // Uma prévia aguardando por vez; justificativa mínima na exclusão.
      await expect(banco.pool.query(`INSERT INTO mapa_titulo_excluido (documento, titulo_id, justificativa, excluido_por) VALUES ('93894954000176', 1, 'x', $1)`, [u])).rejects.toThrow()
    } finally {
      rmSync(antigas, { recursive: true, force: true })
      await banco.encerrar()
    }
  })
})
