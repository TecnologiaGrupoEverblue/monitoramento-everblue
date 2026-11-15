import { useState } from 'react'
import { sessaoRepository } from '../../repositories'

/** Foto da conta (ou iniciais), no padrão do cabeçalho e da gaveta. */
export function Avatar({ nome, temFoto, tamanho = 36 }: { nome: string; temFoto: boolean; tamanho?: number }) {
  const [falhou, setFalhou] = useState(false)
  const iniciais = nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
  return (
    <span
      className="relative flex flex-shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold text-white"
      style={{ width: tamanho, height: tamanho, background: 'linear-gradient(135deg, var(--royal), var(--roxo))' }}
      aria-hidden="true"
    >
      {temFoto && !falhou ? <img src={sessaoRepository.urlFoto} alt="" className="h-full w-full object-cover" onError={() => setFalhou(true)} /> : iniciais || '?'}
    </span>
  )
}
