import type { FinalidadeArquivo, SituacaoArquivo } from '@monitoramento/dominio'

export const ROTULO_FINALIDADE: Record<FinalidadeArquivo, string> = {
  importado: 'Importado',
  processado: 'Processado',
  exportado: 'Exportado',
  anexo: 'Anexo',
}

export const ROTULO_SITUACAO: Record<SituacaoArquivo, string> = {
  ATIVO: 'Ativo',
  ARQUIVADO: 'Arquivado',
  EXCLUIDO: 'Excluído',
  EXPURGADO: 'Expurgado',
}

/** Cor semântica por situação (tokens do tema, nunca cor fixa). */
/** Situação do arquivo → selo (V26). */
export const SELO_SITUACAO: Record<SituacaoArquivo, 'sucesso' | 'neutro' | 'alerta' | 'erro'> = {
  ATIVO: 'sucesso',
  ARQUIVADO: 'neutro',
  EXCLUIDO: 'alerta',
  EXPURGADO: 'erro',
}

export const ROTULO_EVENTO: Record<string, string> = {
  enviado: 'Enviado',
  nova_versao: 'Nova versão',
  versao_restaurada: 'Versão restaurada',
  baixado: 'Baixado',
  metadados_alterados: 'Dados alterados',
  arquivado: 'Arquivado',
  reativado: 'Reativado',
  excluido: 'Excluído',
  expurgado: 'Expurgado definitivamente',
}
