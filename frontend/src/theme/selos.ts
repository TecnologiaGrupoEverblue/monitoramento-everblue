/** Selo único do Padrão Visual V26: significado → situação. */
export type VarianteSelo = 'sucesso' | 'alerta' | 'erro' | 'info' | 'neutro'

// Significado → situação do selo. Valor desconhecido aparece como veio, em neutro.
export const SELO_STATUS: Record<string, VarianteSelo> = { NORMAL: 'sucesso', MONITORAMENTO: 'alerta', SAIDA_DE_RISCO: 'alerta', RECUPERACAO_DE_CREDITO: 'erro', JURIDICO: 'erro' }
export const SELO_CRITICIDADE: Record<string, VarianteSelo> = { NORMAL: 'sucesso', ATENCAO: 'alerta', CRITICA: 'erro' }
export const SELO_GRAVIDADE: Record<string, VarianteSelo> = { VERDE: 'sucesso', AMARELO: 'alerta', VERMELHO: 'erro' }
export const SELO_PRIORIDADE: Record<string, VarianteSelo> = { ALTA: 'erro', MEDIA: 'alerta', BAIXA: 'neutro' }
export const SELO_PLANO: Record<string, VarianteSelo> = { ATRASADO: 'erro', EM_DIA: 'alerta', CONCLUIDO: 'sucesso' }
export const SELO_CLASSIFICADA: Record<string, VarianteSelo> = { REGULAR: 'sucesso', ATENCAO: 'alerta', CRITICO: 'erro', APARTADO: 'neutro' }
export const SELO_ENQUADRAMENTO: Record<string, VarianteSelo> = { ENQUADRADO: 'sucesso', DESENQUADRADO: 'erro', APARTADO: 'neutro' }

