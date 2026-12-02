/**
 * Títulos da Cobrança Vinculada do cliente no painel do Mapa (1.7.0).
 *
 * Excluir é na própria linha (sem janela): desmarcar "No cálculo" abre, logo
 * abaixo do título, o campo da justificativa com "Excluir do cálculo" e
 * "Cancelar". O título excluído continua na lista, riscado, com a
 * justificativa, quem e quando, e "Desfazer" — mostra que esteve no cálculo.
 */
import { Fragment, useId, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { esquemaExclusaoTituloMapa } from '@monitoramento/dominio'
import type { TituloMapa } from '../../models/types'
import { consultas, invalidar } from '../../consultas'
import { mapaGarantiasRepository } from '../../repositories'
import { ErroApi } from '../../api/cliente'
import { Carregando, ErroCarga } from '../ui/EstadoCarga'
import { formatarMoeda } from '../../utils/formatters'

const POR_PAGINA = 20
type Filtro = 'TODOS' | 'NO_CALCULO' | 'EXCLUIDOS'

const dataBr = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' })

const SITUACAO: Record<TituloMapa['situacao'], { texto: string; classe: string }> = {
  EM_DIA: { texto: 'Em dia', classe: 'selo-sucesso' },
  VAGAO: { texto: 'Vencido · vagão', classe: 'selo-erro' },
  MANIFESTO: { texto: 'Manifesto', classe: 'selo-alerta' },
  PRORROGADO: { texto: 'Prorrogado', classe: 'selo-info' },
}

/** Rótulos até o Bitfin informar número e sacado (consulta de colunas pendente). */
const rotuloTitulo = (t: TituloMapa) => (t.tituloId !== null ? `Título ${t.tituloId}` : 'Título sem identificação')
const rotuloSacado = (t: TituloMapa) => `Sacado ${t.sacadoId}`

export function TitulosClienteMapa({ documento, podeEditar }: { documento: string; podeEditar: boolean }) {
  const q = useQuery(consultas.titulosMapa(documento))
  const clienteConsultas = useQueryClient()
  const idBusca = useId()
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('TODOS')
  const [limite, setLimite] = useState(POR_PAGINA)
  const [excluindo, setExcluindo] = useState<number | null>(null)
  const [justificativa, setJustificativa] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const titulos = useMemo(() => q.data?.titulos ?? [], [q.data])
  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return titulos.filter(
      (t) =>
        (filtro === 'TODOS' || (filtro === 'EXCLUIDOS') === Boolean(t.excluido)) &&
        (!termo || `${rotuloTitulo(t)} ${rotuloSacado(t)} ${t.tituloId ?? ''} ${t.sacadoId}`.toLowerCase().includes(termo)),
    )
  }, [titulos, busca, filtro])

  if (q.isError) return <ErroCarga erro={q.error} aoTentarDeNovo={() => void q.refetch()} titulo="Não foi possível carregar os títulos deste cliente." />
  if (!q.data) return <Carregando forma="lista" linhas={4} texto="Carregando títulos…" />

  const excluidos = titulos.filter((t) => t.excluido).length
  const atualizar = () => invalidar(clienteConsultas, 'mapa')

  async function confirmarExclusao(t: TituloMapa) {
    const v = esquemaExclusaoTituloMapa.safeParse({ justificativa })
    if (!v.success) {
      setErro(v.error.issues[0]?.message ?? 'Informe a justificativa.')
      return
    }
    setOcupado(true)
    setErro(null)
    try {
      await mapaGarantiasRepository.excluirTitulo(documento, t.tituloId!, v.data.justificativa)
      setExcluindo(null)
      setJustificativa('')
      await atualizar()
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Não foi possível excluir o título.')
    } finally {
      setOcupado(false)
    }
  }

  async function desfazer(t: TituloMapa) {
    setOcupado(true)
    setErro(null)
    try {
      await mapaGarantiasRepository.desfazerExclusao(documento, t.tituloId!)
      await atualizar()
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Não foi possível desfazer.')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold" style={{ color: 'var(--cor-texto-secundario)' }}>
          Títulos da Cobrança Vinculada · {titulos.length} em aberto · {excluidos} excluído(s) do cálculo
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={idBusca} className="sr-only">
            Buscar título ou sacado
          </label>
          <input id={idBusca} className="campo w-56" placeholder="Buscar título ou sacado" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select className="campo w-44" aria-label="Mostrar" value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)}>
            <option value="TODOS">Todos</option>
            <option value="NO_CALCULO">Só no cálculo</option>
            <option value="EXCLUIDOS">Só excluídos</option>
          </select>
        </div>
      </div>
      {erro && (
        <div className="aviso aviso-erro" role="alert">
          {erro}
        </div>
      )}
      {titulos.length === 0 ? (
        <p className="py-3 text-center text-sm" style={{ color: 'var(--cor-texto-secundario)' }}>
          Nenhum título em aberto na Cobrança Vinculada deste cliente na última foto.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="tabela w-full min-w-[820px] text-sm">
            <thead>
              <tr>
                <th className="px-2 py-2">No cálculo</th>
                <th className="px-2 py-2">Título</th>
                <th className="px-2 py-2">Sacado</th>
                <th className="px-2 py-2 text-right">Vencimento</th>
                <th className="px-2 py-2 text-right">Saldo</th>
                <th className="px-2 py-2">Situação</th>
                <th className="px-2 py-2">Exclusão</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.slice(0, limite).map((t) => {
                const chave = t.tituloId ?? `${t.sacadoId}-${t.vencimento}-${t.saldo}`
                const fora = Boolean(t.excluido)
                const abrindo = excluindo !== null && excluindo === t.tituloId
                const risca = fora ? 'line-through decoration-[var(--ouro)]' : ''
                const sit = SITUACAO[t.situacao]
                return (
                  <Fragment key={chave}>
                    <tr style={fora ? { color: 'var(--texto-apagado)' } : abrindo ? { background: 'var(--ouro-fundo)' } : undefined}>
                      <td className="px-2 py-1.5">
                        <input
                          type="checkbox"
                          className="h-4 w-4"
                          aria-label={`${rotuloTitulo(t)} no cálculo`}
                          checked={!fora && !abrindo}
                          disabled={!podeEditar || ocupado || t.tituloId === null || fora}
                          onChange={() => {
                            setErro(null)
                            setJustificativa('')
                            setExcluindo(abrindo ? null : t.tituloId)
                          }}
                        />
                      </td>
                      <td className={`px-2 py-1.5 ${risca}`}>{rotuloTitulo(t)}</td>
                      <td className={`px-2 py-1.5 ${risca}`}>{rotuloSacado(t)}</td>
                      <td className={`numeros-tabulares px-2 py-1.5 text-right ${risca}`}>{dataBr(t.vencimento)}</td>
                      <td className={`numeros-tabulares px-2 py-1.5 text-right ${risca}`}>{formatarMoeda(t.saldo)}</td>
                      <td className="px-2 py-1.5">
                        <span className={`selo ${sit.classe}`}>{t.situacao === 'MANIFESTO' && t.manifesto ? t.manifesto : sit.texto}</span>
                      </td>
                      <td className="px-2 py-1.5 text-xs">
                        {t.excluido ? (
                          <span>
                            {t.excluido.justificativa} · {t.excluido.responsavel}, {quando(t.excluido.em)}
                            {podeEditar && (
                              <>
                                {' · '}
                                <button type="button" className="underline" style={{ color: 'var(--ouro)' }} disabled={ocupado} onClick={() => void desfazer(t)}>
                                  Desfazer
                                </button>
                              </>
                            )}
                          </span>
                        ) : abrindo ? (
                          <span style={{ color: 'var(--ouro)' }}>Informe a justificativa ↓</span>
                        ) : (
                          <span style={{ color: 'var(--texto-apagado)' }}>—</span>
                        )}
                      </td>
                    </tr>
                    {abrindo && (
                      <tr style={{ background: 'var(--ouro-fundo)' }}>
                        <td colSpan={7} className="px-2 py-2">
                          <form
                            className="flex flex-wrap items-center gap-2 pl-8"
                            onSubmit={(e) => {
                              e.preventDefault()
                              void confirmarExclusao(t)
                            }}
                          >
                            <input
                              className="campo min-w-0 max-w-xl flex-1"
                              aria-label={`Justificativa da exclusão do ${rotuloTitulo(t)}`}
                              placeholder="Justificativa da exclusão (obrigatória)"
                              maxLength={1000}
                              value={justificativa}
                              onChange={(e) => setJustificativa(e.target.value)}
                              autoFocus
                            />
                            <button type="submit" className="botao botao-primario" disabled={ocupado}>
                              {ocupado ? 'Excluindo…' : 'Excluir do cálculo'}
                            </button>
                            <button type="button" className="botao botao-secundario" onClick={() => setExcluindo(null)}>
                              Cancelar
                            </button>
                          </form>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
          {filtrados.length > limite && (
            <p className="py-2 text-center text-xs" style={{ color: 'var(--cor-texto-secundario)' }}>
              Mostrando {limite} de {filtrados.length} ·{' '}
              <button type="button" className="underline" style={{ color: 'var(--ouro)' }} onClick={() => setLimite((n) => n + POR_PAGINA)}>
                Mostrar mais
              </button>
            </p>
          )}
          {filtrados.length === 0 && (
            <p className="py-3 text-center text-sm" style={{ color: 'var(--cor-texto-secundario)' }}>
              Nenhum título com este filtro.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

