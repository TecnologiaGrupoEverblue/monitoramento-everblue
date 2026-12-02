import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CriticidadeBadge, StatusBadge } from './Badges'
import { KpiCard } from './Card'
import { ErroCarga } from './EstadoCarga'
import { Modal } from './Modal'
import { NomeCliente } from './NomeCliente'

describe('selos (padrão V26)', () => {
  it('selo único do padrão V26 (.selo + situação), com o rótulo em português', () => {
    render(<StatusBadge status="SAIDA_DE_RISCO" />)
    expect(screen.getByText('Saída de Risco').className).toBe('selo selo-alerta')
  })
  it('valor desconhecido aparece como veio, sem quebrar a tela', () => {
    render(<CriticidadeBadge criticidade="NOVA" />)
    expect(screen.getByText('NOVA').className).toBe('selo selo-neutro')
  })
})

describe('NomeCliente', () => {
  it('nome sempre acompanhado do CNPJ formatado', () => {
    render(<NomeCliente nome="GF Pneus" documento="93894954000176" />)
    expect(screen.getByText('GF Pneus')).toBeTruthy()
    expect(screen.getByText('93.894.954/0001-76')).toBeTruthy()
  })
  it('sem nome mostra traço', () => {
    render(<NomeCliente nome={null} />)
    expect(screen.getByText('—')).toBeTruthy()
  })
})

describe('ErroCarga (falha nunca vira lista vazia)', () => {
  it('anuncia o erro e oferece tentar de novo', async () => {
    const tentar = vi.fn()
    render(<ErroCarga erro={new Error('Bitfin indisponível')} aoTentarDeNovo={tentar} />)
    expect(screen.getByRole('alert').textContent).toContain('Bitfin indisponível')
    await userEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }))
    expect(tentar).toHaveBeenCalledOnce()
  })
})

describe('Modal', () => {
  it('é um diálogo nomeado, recebe o foco e fecha com Esc', () => {
    const fechar = vi.fn()
    render(
      <Modal titulo="Detalhe do item" aoFechar={fechar}>
        <p>conteúdo</p>
      </Modal>,
    )
    const dialogo = screen.getByRole('dialog', { name: 'Detalhe do item' })
    expect(document.activeElement).toBe(dialogo)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(fechar).toHaveBeenCalledOnce()
  })
})

describe('KpiCard — comparação com a semana anterior', () => {
  it('piora (subiu) em dourado; melhora (caiu) em verde', () => {
    const { rerender } = render(<KpiCard titulo="Vencido" valor="x" valorAnterior={{ atual: 200, anterior: 100 }} />)
    expect(screen.getByText(/vs\. semana anterior/).style.color).toBe('var(--cor-piora)')
    rerender(<KpiCard titulo="Vencido" valor="x" valorAnterior={{ atual: 50, anterior: 100 }} />)
    expect(screen.getByText(/vs\. semana anterior/).style.color).toBe('var(--sucesso)')
  })
  it('sem posição anterior não mostra variação', () => {
    render(<KpiCard titulo="Vencido" valor="x" />)
    expect(screen.queryByText(/vs\. semana anterior/)).toBeNull()
  })
})
