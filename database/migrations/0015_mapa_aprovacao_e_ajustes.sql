-- 0015 — Mapa de Garantias 1.7.0 (ADR-028).
--
--   * Dedução da cobrança vinculada (valor com justificativa, sempre subtrai)
--     substitui as "deduções manuais". As já lançadas são somadas e passam
--     para o novo campo, com as justificativas juntas; a coluna antiga fica
--     como estava (histórico) e deixa de ser usada.
--   * Títulos excluídos do cálculo, por cliente, com justificativa, quem e
--     quando. Desfazer remove a linha (o registro fica na auditoria).
--   * Envio manual com aprovação: prévia (o que foi conferido fica guardado),
--     aprovação e fila de envio processada em segundo plano no servidor.
--     O envio diário automático é desligado.

ALTER TABLE mapa_config_cliente ADD COLUMN deducao_cobranca JSONB;

-- Deduções manuais já lançadas → dedução da cobrança vinculada.
WITH d AS (
  SELECT c.documento,
         round(sum((x->>'valor')::numeric), 2) AS valor,
         left(string_agg(x->>'justificativa', ' · ' ORDER BY ord), 1000) AS justificativa,
         string_agg(DISTINCT x->>'responsavel', ', ') AS responsavel,
         max(x->>'data') AS data
    FROM mapa_config_cliente c
   CROSS JOIN LATERAL jsonb_array_elements(c.deducoes) WITH ORDINALITY AS e(x, ord)
   GROUP BY c.documento
)
UPDATE mapa_config_cliente c
   SET deducao_cobranca = jsonb_build_object('valor', d.valor, 'justificativa', d.justificativa, 'responsavel', d.responsavel, 'data', d.data)
  FROM d
 WHERE d.documento = c.documento AND d.valor > 0;

INSERT INTO auditoria (acao, resultado, recurso_tipo, recurso_id, motivo, detalhes)
SELECT 'mapa.deducoes_migradas', 'sucesso', 'migracao', '0015',
       'ADR-028: deduções manuais passam a ser a dedução da cobrança vinculada',
       jsonb_build_object('clientes', count(*), 'detalhe',
         COALESCE(jsonb_agg(jsonb_build_object('documento', documento, 'antes', deducoes, 'depois', deducao_cobranca)), '[]'::jsonb))
  FROM mapa_config_cliente
 WHERE jsonb_array_length(deducoes) > 0
HAVING count(*) > 0;

CREATE TABLE mapa_titulo_excluido (
  documento      TEXT NOT NULL REFERENCES mapa_cliente (documento),
  titulo_id      BIGINT NOT NULL CHECK (titulo_id > 0),
  justificativa  TEXT NOT NULL CHECK (length(btrim(justificativa)) BETWEEN 3 AND 1000),
  excluido_por   UUID NOT NULL REFERENCES usuario (id),
  excluido_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (documento, titulo_id)
);

-- Prévia: o mapa conferido (linhas) fica guardado; o que é aprovado e enviado
-- é exatamente isso. Só uma prévia aguardando aprovação por vez.
CREATE TABLE mapa_previa (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  foto_id              UUID NOT NULL REFERENCES foto_execucao (id),
  status               TEXT NOT NULL CHECK (status IN ('AGUARDANDO', 'APROVADA', 'DESCARTADA', 'SUBSTITUIDA')),
  conteudo             JSONB NOT NULL,
  impressao            TEXT NOT NULL,
  arquivo_previa_id    UUID REFERENCES arquivo (id),
  gerada_por           UUID NOT NULL REFERENCES usuario (id),
  gerada_em            TIMESTAMPTZ NOT NULL DEFAULT now(),
  decidida_por         UUID REFERENCES usuario (id),
  decidida_em          TIMESTAMPTZ,
  motivo               TEXT,
  lote_id              UUID,
  arquivo_aprovado_id  UUID REFERENCES arquivo (id),
  CHECK ((status = 'AGUARDANDO') = (decidida_em IS NULL)),
  CHECK (status <> 'APROVADA' OR (lote_id IS NOT NULL AND decidida_por IS NOT NULL))
);
CREATE UNIQUE INDEX mapa_previa_uma_aguardando ON mapa_previa ((TRUE)) WHERE status = 'AGUARDANDO';
CREATE INDEX mapa_previa_gerada_em ON mapa_previa (gerada_em DESC);

-- Fila do envio (segundo plano). O resultado final de cada e-mail continua
-- no registro append-only mapa_envio.
CREATE TABLE mapa_envio_fila (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  previa_id      UUID NOT NULL REFERENCES mapa_previa (id),
  lote_id        UUID NOT NULL,
  destinatario   TEXT NOT NULL,
  papeis         TEXT[] NOT NULL,
  clientes       TEXT[] NOT NULL,
  status         TEXT NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE', 'PROCESSANDO', 'CONCLUIDO')),
  resultado      TEXT CHECK (resultado IN ('ENVIADO', 'FALHOU', 'NAO_ENVIADO')),
  tentativas     INT NOT NULL DEFAULT 0,
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT now(),
  iniciado_em    TIMESTAMPTZ,
  concluido_em   TIMESTAMPTZ,
  CHECK ((status = 'CONCLUIDO') = (resultado IS NOT NULL)),
  UNIQUE (lote_id, destinatario)
);
CREATE INDEX mapa_envio_fila_pendente ON mapa_envio_fila (criado_em) WHERE status <> 'CONCLUIDO';

ALTER TABLE mapa_envio ADD COLUMN previa_id UUID REFERENCES mapa_previa (id);

-- Envio diário automático desligado (o mapa só sai depois de aprovado).
UPDATE mapa_agendamento SET ativo = FALSE, atualizado_em = now() WHERE id = 1;
