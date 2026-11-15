/**
 * ARQUIVO ÚNICO DE TEMA — EverBlue Monitoramento
 * -------------------------------------------------
 * Padrão visual da Intranet Everblue (tema escuro institucional). As cores de
 * verdade vivem como variáveis CSS em `src/index.css`; aqui ficam só os
 * mapeamentos usados pelos componentes. Nenhum outro arquivo deve conter cor
 * fixa.
 *
 * As cores de RISCO (verde/amarelo/vermelho/cinza) são semânticas e não
 * devem ser usadas para nenhum outro propósito — em especial, nunca
 * reaproveitar o dourado da marca perto de um badge de status.
 */

const v = (nome: string) => `var(--${nome})`

export const marca = {
  primaria: 'var(--marinho)',
  secundaria: 'var(--royal)',
  violeta: 'var(--roxo)',
  dourado: 'var(--ouro)',
} as const

export const risco = {
  normal: v('cor-normal'),
  normalFundo: v('cor-normal-fundo'),
  atencao: v('cor-atencao'),
  atencaoFundo: v('cor-atencao-fundo'),
  critico: v('cor-critico'),
  criticoFundo: v('cor-critico-fundo'),
  saida: v('cor-saida'),
  saidaFundo: v('cor-saida-fundo'),
  inativo: v('cor-inativo'),
  inativoFundo: v('cor-inativo-fundo'),
} as const

export const statusCor: Record<string, { texto: string; fundo: string }> = {
  NORMAL: { texto: risco.normal, fundo: risco.normalFundo },
  MONITORAMENTO: { texto: risco.atencao, fundo: risco.atencaoFundo },
  SAIDA_DE_RISCO: { texto: risco.saida, fundo: risco.saidaFundo },
  RECUPERACAO_DE_CREDITO: { texto: risco.critico, fundo: risco.criticoFundo },
  JURIDICO: { texto: risco.critico, fundo: risco.criticoFundo },
}

export const criticidadeCor: Record<string, { texto: string; fundo: string }> = {
  NORMAL: { texto: risco.normal, fundo: risco.normalFundo },
  ATENCAO: { texto: risco.atencao, fundo: risco.atencaoFundo },
  CRITICA: { texto: risco.critico, fundo: risco.criticoFundo },
}

/** Classificação semanal (regras da base do comitê). */
export const criticidadeClassificadaCor: Record<string, { texto: string; fundo: string }> = {
  REGULAR: { texto: risco.normal, fundo: risco.normalFundo },
  ATENCAO: { texto: risco.atencao, fundo: risco.atencaoFundo },
  CRITICO: { texto: risco.critico, fundo: risco.criticoFundo },
  APARTADO: { texto: risco.inativo, fundo: risco.inativoFundo },
}

export const enquadramentoCor: Record<string, { texto: string; fundo: string }> = {
  ENQUADRADO: { texto: risco.normal, fundo: risco.normalFundo },
  DESENQUADRADO: { texto: risco.critico, fundo: risco.criticoFundo },
  APARTADO: { texto: risco.inativo, fundo: risco.inativoFundo },
}

export const gravidadeCor: Record<string, { texto: string; fundo: string }> = {
  VERDE: { texto: risco.normal, fundo: risco.normalFundo },
  AMARELO: { texto: risco.atencao, fundo: risco.atencaoFundo },
  VERMELHO: { texto: risco.critico, fundo: risco.criticoFundo },
}

export const prioridadeCor: Record<string, { texto: string; fundo: string }> = {
  ALTA: { texto: risco.critico, fundo: risco.criticoFundo },
  MEDIA: { texto: risco.atencao, fundo: risco.atencaoFundo },
  BAIXA: { texto: risco.inativo, fundo: risco.inativoFundo },
}

export const statusPlanoCor: Record<string, { texto: string; fundo: string }> = {
  ATRASADO: { texto: risco.critico, fundo: risco.criticoFundo },
  EM_DIA: { texto: risco.atencao, fundo: risco.atencaoFundo },
  CONCLUIDO: { texto: risco.normal, fundo: risco.normalFundo },
}

// Paleta neutra para gráficos sem significado de risco (gerente, plataforma,
// produto, setor, grupo) — tons da marca, nunca as cores semânticas acima.
// Padrão V26: só tokens (o dourado é reservado a "onde você está").
export const graficoPaleta = [
  'var(--info)',
  'var(--roxo)',
  'var(--gelo)',
  'color-mix(in srgb, var(--roxo) 55%, var(--gelo))',
  'color-mix(in srgb, var(--info) 50%, var(--royal))',
  'color-mix(in srgb, var(--gelo) 55%, var(--royal))',
  'color-mix(in srgb, var(--roxo) 50%, var(--info))',
  'var(--neutro)',
]
