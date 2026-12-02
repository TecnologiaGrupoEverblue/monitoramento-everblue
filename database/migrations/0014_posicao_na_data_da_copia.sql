-- 0014 — Posição gravada pela foto do Bitfin vai para a DATA DA CÓPIA (ADR-027, 1.6.3).
--
-- Até a 1.6.2 a foto com "gravar posição" usava a data do próximo comitê sem
-- ata. Como a ata de 02/11/2026 não foi gerada, as cópias de 05/11, 06/11 e
-- 13/11 ficaram todas "presas" em 02/11 (cada uma substituindo a anterior).
--
-- Esta migração corrige o que já está gravado: cada posição que veio de uma
-- foto e está numa data diferente do dia em que a cópia foi confirmada passa
-- para o dia da cópia (horário de Brasília). Vão junto, para o mesmo dia, a
-- classificação, os pareceres do checklist e os restritivos daquele cliente
-- naquela data. A posição original (snapshot e classificação) fica guardada
-- no histórico de substituídas (append-only), e o movimento fica na auditoria.
--
-- Não mexe em: posições de planilha; datas cujo comitê já tem ata (travadas);
-- e cliente que já tenha posição no dia de destino (registrado na auditoria).

SET LOCAL monitoramento.substituicao_posicao = 'on';

CREATE TEMP TABLE posicao_a_mover ON COMMIT DROP AS
SELECT s.id AS snapshot_id,
       s.cliente_id,
       s.semana_ref AS de,
       (i.confirmado_em AT TIME ZONE 'America/Sao_Paulo')::date AS para,
       s.importacao_id
  FROM snapshot_semanal s
  JOIN importacao i ON i.id = s.importacao_id
  JOIN foto_execucao f ON f.importacao_id = i.id
 WHERE i.confirmado_em IS NOT NULL
   AND (i.confirmado_em AT TIME ZONE 'America/Sao_Paulo')::date <> s.semana_ref
   AND NOT EXISTS (SELECT 1 FROM comite c WHERE c.data = s.semana_ref AND c.status = 'REALIZADO');

-- Conflito: o cliente já tem posição no dia de destino → não move (fica registrado).
CREATE TEMP TABLE posicao_conflito ON COMMIT DROP AS
SELECT m.* FROM posicao_a_mover m
 WHERE EXISTS (SELECT 1 FROM snapshot_semanal x WHERE x.cliente_id = m.cliente_id AND x.semana_ref = m.para);
DELETE FROM posicao_a_mover m USING posicao_conflito c WHERE m.snapshot_id = c.snapshot_id;

-- 1. Guarda as originais no histórico de substituídas.
INSERT INTO snapshot_semanal_substituido
SELECT s.*, now(), m.importacao_id
  FROM snapshot_semanal s JOIN posicao_a_mover m ON m.snapshot_id = s.id;
INSERT INTO classificacao_semanal_substituida
SELECT c.*, now(), m.importacao_id
  FROM classificacao_semanal c JOIN posicao_a_mover m ON m.cliente_id = c.cliente_id AND m.de = c.semana_ref;

-- 2. Monta as novas linhas (iguais, só com a data da cópia).
CREATE TEMP TABLE snapshot_novo ON COMMIT DROP AS
SELECT (jsonb_populate_record(NULL::snapshot_semanal, to_jsonb(s) || jsonb_build_object('semana_ref', m.para))).*
  FROM snapshot_semanal s JOIN posicao_a_mover m ON m.snapshot_id = s.id;
CREATE TEMP TABLE classificacao_nova ON COMMIT DROP AS
SELECT (jsonb_populate_record(NULL::classificacao_semanal, to_jsonb(c) || jsonb_build_object('semana_ref', m.para))).*
  FROM classificacao_semanal c JOIN posicao_a_mover m ON m.cliente_id = c.cliente_id AND m.de = c.semana_ref;

-- 3. Troca (append-only: só dentro da sessão de substituição; o gatilho recusa data com ata).
DELETE FROM classificacao_semanal c USING posicao_a_mover m WHERE m.cliente_id = c.cliente_id AND m.de = c.semana_ref;
DELETE FROM snapshot_semanal s USING posicao_a_mover m WHERE m.snapshot_id = s.id;
INSERT INTO snapshot_semanal SELECT * FROM snapshot_novo;
INSERT INTO classificacao_semanal SELECT * FROM classificacao_nova;

-- 4. Pareceres do checklist e restritivos acompanham a posição.
UPDATE checklist_analise a SET semana_ref = m.para
  FROM posicao_a_mover m
 WHERE a.cliente_id = m.cliente_id AND a.semana_ref = m.de
   AND NOT EXISTS (SELECT 1 FROM checklist_analise x WHERE x.cliente_id = a.cliente_id AND x.semana_ref = m.para AND x.item = a.item);
UPDATE restritivo_semanal r SET semana_ref = m.para
  FROM posicao_a_mover m
 WHERE r.cliente_id = m.cliente_id AND r.semana_ref = m.de
   AND NOT EXISTS (SELECT 1 FROM restritivo_semanal x WHERE x.cliente_id = r.cliente_id AND x.semana_ref = m.para AND x.tipo = r.tipo);

-- 5. A importação e a execução da foto passam a apontar para o dia da cópia.
UPDATE importacao i SET semana_ref = d.para
  FROM (SELECT DISTINCT importacao_id, para FROM posicao_a_mover) d
 WHERE i.id = d.importacao_id;
UPDATE foto_execucao f SET semana_ref = d.para
  FROM (SELECT DISTINCT importacao_id, para FROM posicao_a_mover) d
 WHERE f.importacao_id = d.importacao_id;

SET LOCAL monitoramento.substituicao_posicao = 'off';

-- 6. Auditoria do movimento (sem dado de cliente além dos ids internos).
INSERT INTO auditoria (acao, resultado, recurso_tipo, recurso_id, motivo, detalhes)
SELECT 'posicao.movida_para_data_da_copia', 'sucesso', 'migracao', '0014',
       'ADR-027: posição da foto vai para a data da cópia',
       jsonb_build_object(
         'movidas', (SELECT count(*) FROM posicao_a_mover),
         'porData', COALESCE((SELECT jsonb_object_agg(k, n) FROM (SELECT de::text || ' -> ' || para::text AS k, count(*) AS n FROM posicao_a_mover GROUP BY de, para) g), '{}'::jsonb),
         'conflitosNaoMovidos', COALESCE((SELECT jsonb_agg(jsonb_build_object('cliente', cliente_id, 'de', de, 'para', para)) FROM posicao_conflito), '[]'::jsonb)
       );
