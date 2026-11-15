import type { ReactNode } from 'react'
import { SELO_CLASSIFICADA, SELO_CRITICIDADE, SELO_ENQUADRAMENTO, SELO_GRAVIDADE, SELO_PLANO, SELO_PRIORIDADE, SELO_STATUS, type VarianteSelo } from '../../theme/selos'
import { CRITICIDADE_LABEL, GRAVIDADE_LABEL, PRIORIDADE_LABEL, ROTULO_CRITICIDADE_CLASSIFICADA, ROTULO_ENQUADRAMENTO, STATUS_LABEL, STATUS_PLANO_LABEL } from '../../utils/formatters'

/** Selo único (V26): `.selo` + a cor do significado. Nenhuma outra pílula. */
export function Selo({ variante, children, titulo }: { variante: VarianteSelo; children: ReactNode; titulo?: string }) {
  return (
    <span className={`selo selo-${variante}`} title={titulo}>
      {children}
    </span>
  )
}

const selo = (mapa: Record<string, VarianteSelo>, rotulos: Record<string, string>, valor: string) => <Selo variante={mapa[valor] ?? 'neutro'}>{rotulos[valor] ?? valor}</Selo>

export function StatusBadge({ status }: { status: string }) {
  return selo(SELO_STATUS, STATUS_LABEL, status)
}
export function CriticidadeBadge({ criticidade }: { criticidade: string }) {
  return selo(SELO_CRITICIDADE, CRITICIDADE_LABEL, criticidade)
}
export function GravidadeBadge({ gravidade }: { gravidade: string }) {
  return selo(SELO_GRAVIDADE, GRAVIDADE_LABEL, gravidade)
}
export function PrioridadeBadge({ prioridade }: { prioridade: string }) {
  return selo(SELO_PRIORIDADE, PRIORIDADE_LABEL, prioridade)
}
export function StatusPlanoBadge({ status }: { status: string }) {
  return selo(SELO_PLANO, STATUS_PLANO_LABEL, status)
}
export function CriticidadeClassificadaBadge({ criticidade }: { criticidade: string }) {
  return selo(SELO_CLASSIFICADA, ROTULO_CRITICIDADE_CLASSIFICADA as Record<string, string>, criticidade)
}
export function EnquadramentoBadge({ enquadramento }: { enquadramento: string }) {
  return selo(SELO_ENQUADRAMENTO, ROTULO_ENQUADRAMENTO as Record<string, string>, enquadramento)
}
