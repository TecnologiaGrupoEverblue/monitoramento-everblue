import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TabelaResponsiva, type Coluna } from './TabelaResponsiva'

type Linha = { id: string; nome: string; risco: string }
const linhas: Linha[] = [
  { id: 'a', nome: 'Alfa Ltda', risco: 'R$ 10,00' },
  { id: 'b', nome: 'Beta S.A.', risco: 'R$ 20,00' },
]

function colunas(aoAcao = vi.fn()): Coluna<Linha>[] {
  return [
    { chave: 'nome', titulo: 'Cliente', principal: true, render: (l) => l.nome },
    { chave: 'risco', titulo: 'Risco', alinhar: 'right', ocultar: 'xl', render: (l) => l.risco },
    { chave: 'acao', titulo: 'Ações', acao: true, render: (l) => <button onClick={() => aoAcao(l.id)}>Abrir {l.id}</button> },
  ]
}

describe('TabelaResponsiva', () => {
  it('mostra a mensagem de vazio, sem tabela', () => {
    render(<TabelaResponsiva linhas={[]} colunas={colunas()} chave={(l) => l.id} rotulo="Clientes" vazio="Nenhum cliente." />)
    expect(screen.getByText('Nenhum cliente.')).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('monta tabela (telas largas) e cartões (celular) com as mesmas linhas', () => {
    render(<TabelaResponsiva linhas={linhas} colunas={colunas()} chave={(l) => l.id} rotulo="Clientes" />)
    const tabela = screen.getByRole('table', { name: 'Clientes' })
    expect(within(tabela).getAllByRole('row')).toHaveLength(3)
    const cartoes = screen.getByRole('list', { name: 'Clientes' })
    expect(within(cartoes).getAllByRole('listitem')).toHaveLength(2)
    // Coluna secundária sai da tabela em telas médias, mas fica no cartão.
    expect(within(tabela).getByRole('columnheader', { name: 'Risco' }).className).toContain('hidden xl:table-cell')
    expect(within(cartoes).getAllByText('Risco')).toHaveLength(2)
  })

  it('linha clicável abre por clique, Enter e espaço; o botão de ação não abre a linha', async () => {
    const aoClicar = vi.fn()
    const aoAcao = vi.fn()
    const u = userEvent.setup()
    render(<TabelaResponsiva linhas={linhas} colunas={colunas(aoAcao)} chave={(l) => l.id} rotulo="Clientes" aoClicar={aoClicar} />)
    const [, primeira] = within(screen.getByRole('table')).getAllByRole('row')
    await u.click(within(primeira).getByText('Alfa Ltda'))
    expect(aoClicar).toHaveBeenLastCalledWith(linhas[0])
    primeira.focus()
    await u.keyboard('{Enter}')
    await u.keyboard(' ')
    expect(aoClicar).toHaveBeenCalledTimes(3)
    await u.click(within(primeira).getByRole('button', { name: 'Abrir a' }))
    expect(aoAcao).toHaveBeenCalledWith('a')
    expect(aoClicar).toHaveBeenCalledTimes(3)
  })

  it('Enter dentro de um controle da linha não abre a linha (regressão do parecer)', async () => {
    const aoClicar = vi.fn()
    const u = userEvent.setup()
    const cols: Coluna<Linha>[] = [{ chave: 'campo', titulo: 'Parecer', render: (l) => <input aria-label={`parecer ${l.id}`} /> }]
    render(<TabelaResponsiva linhas={linhas} colunas={cols} chave={(l) => l.id} rotulo="Clientes" aoClicar={aoClicar} />)
    const campo = within(screen.getByRole('table')).getByLabelText('parecer a')
    await u.type(campo, 'ok ok{Enter}')
    expect(aoClicar).not.toHaveBeenCalled()
  })
})
