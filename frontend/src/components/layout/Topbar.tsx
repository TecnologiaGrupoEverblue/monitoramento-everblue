import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bell, ChevronDown, Filter, LogOut, Menu, Search, X } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { formatarDocumento } from '@monitoramento/dominio'
import { consultas } from '../../consultas'
import { useFiltros } from '../../contexts/FiltrosContext'
import { useSessao } from '../../contexts/SessaoContext'
import { formatarData, formatarDataHora } from '../../utils/formatters'
import { Avatar } from './Avatar'
import { caminhoDaTela, itensVisiveis, SISTEMA } from './navegacao'

/** Fecha um painel flutuante com clique fora e Esc (devolvendo o foco ao botão). */
function usePainel(aberto: boolean, fechar: () => void, botao: React.RefObject<HTMLElement | null>, painel: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!aberto) return
    const clique = (e: MouseEvent) => {
      const alvo = e.target as Node
      if (!painel.current?.contains(alvo) && !botao.current?.contains(alvo)) fechar()
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        fechar()
        botao.current?.focus()
      }
    }
    document.addEventListener('mousedown', clique)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('mousedown', clique)
      document.removeEventListener('keydown', tecla)
    }
  }, [aberto, fechar, botao, painel])
}

const botaoIcone = 'relative flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-[var(--raio-campo)] text-white/80 hover:bg-white/[0.08] hover:text-white'

// ------------------------------------------------------------------ busca Ctrl+K
interface Resultado {
  chave: string
  titulo: string
  detalhe: string
  rota: string
}

function BuscaRapida({ aoFechar }: { aoFechar: () => void }) {
  const { usuario } = useSessao()
  const { opcoes } = useFiltros()
  const navigate = useNavigate()
  const [texto, setTexto] = useState('')
  const [indice, setIndice] = useState(0)
  const idLista = useId()
  const campo = useRef<HTMLInputElement>(null)
  const anterior = useRef<HTMLElement | null>(null)

  useEffect(() => {
    anterior.current = document.activeElement as HTMLElement | null
    campo.current?.focus()
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar()
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('keydown', tecla)
      anterior.current?.focus?.()
    }
  }, [aoFechar])

  const resultados = useMemo<Resultado[]>(() => {
    const t = texto.trim().toLowerCase()
    const digitos = t.replace(/\D/g, '')
    const telas = itensVisiveis(usuario.acessoGestao)
      .filter((i) => !t || i.nome.toLowerCase().includes(t))
      .map((i) => ({ chave: `tela:${i.rota}`, titulo: i.nome, detalhe: `Tela · ${i.grupo}`, rota: i.rota }))
    const clientes = t
      ? opcoes.clientes
          .filter((c) => c.nome.toLowerCase().includes(t) || (digitos.length >= 3 && c.cnpj.replace(/\D/g, '').includes(digitos)))
          .slice(0, 8)
          .map((c) => ({ chave: `cli:${c.id}`, titulo: c.nome, detalhe: `Cliente · ${formatarDocumento(c.cnpj)}`, rota: `/clientes/${c.id}` }))
      : []
    return [...telas, ...clientes]
  }, [texto, opcoes.clientes, usuario.acessoGestao])

  const ir = (r: Resultado | undefined) => {
    if (!r) return
    aoFechar()
    navigate(r.rota)
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/60 px-4 pt-[12vh]" onMouseDown={aoFechar}>
      <div role="dialog" aria-modal="true" aria-label="Buscar telas e clientes" className="painel-flutuante w-full max-w-xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-1 pb-2">
          <Search className="h-4 w-4 flex-shrink-0" style={{ color: 'var(--ouro)' }} aria-hidden="true" />
          <input
            ref={campo}
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={idLista}
            aria-activedescendant={resultados[indice] ? `${idLista}-${indice}` : undefined}
            aria-label="Buscar tela ou cliente (nome ou CNPJ)"
            placeholder="Buscar tela ou cliente (nome ou CNPJ)"
            className="campo"
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value)
              setIndice(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setIndice((i) => Math.min(i + 1, resultados.length - 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setIndice((i) => Math.max(i - 1, 0))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                ir(resultados[indice])
              }
            }}
          />
        </div>
        <ul id={idLista} role="listbox" aria-label="Resultados" className="max-h-[50vh] overflow-y-auto">
          {resultados.length === 0 && (
            <li className="px-3 py-6 text-center text-sm" style={{ color: 'var(--texto-apagado)' }}>
              Nada encontrado para "{texto}".
            </li>
          )}
          {resultados.map((r, i) => (
            <li
              key={r.chave}
              id={`${idLista}-${i}`}
              role="option"
              aria-selected={i === indice}
              onMouseEnter={() => setIndice(i)}
              onClick={() => ir(r)}
              className={`flex min-h-[var(--alvo-toque)] cursor-pointer flex-col justify-center rounded-[var(--raio-campo)] border border-transparent px-3 py-1.5 ${i === indice ? 'selecionado' : ''}`}
            >
              <span className="text-sm font-semibold">{r.titulo}</span>
              <span className="text-xs" style={{ color: 'var(--texto-apagado)' }}>
                {r.detalhe}
              </span>
            </li>
          ))}
        </ul>
        <p className="px-3 pt-2 text-[11px]" style={{ color: 'var(--texto-apagado)' }}>
          ↑ ↓ para escolher · Enter abre · Esc fecha
        </p>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ sino
function Notificacoes() {
  const [aberto, setAberto] = useState(false)
  const botao = useRef<HTMLButtonElement>(null)
  const painel = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { opcoes } = useFiltros()
  const q = useQuery(consultas.alertas())
  usePainel(aberto, () => setAberto(false), botao, painel)
  const nomes = useMemo(() => new Map(opcoes.clientes.map((c) => [c.id, c.nome])), [opcoes.clientes])
  const abertos = useMemo(() => (q.data ?? []).filter((a) => a.status !== 'RESOLVIDO').sort((a, b) => b.data.localeCompare(a.data)), [q.data])
  const qtd = abertos.length

  return (
    <div className="relative">
      <button
        ref={botao}
        type="button"
        className={botaoIcone}
        aria-label={q.isError ? 'Alertas: ! indisponível' : qtd > 0 ? `Alertas em aberto: ${qtd > 99 ? '99+' : qtd}` : 'Alertas: nenhum em aberto'}
        title={q.isError ? 'Alertas indisponíveis' : `${qtd} alerta(s) em aberto`}
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {(qtd > 0 || q.isError) && (
          <span className="absolute right-1.5 top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold" style={{ background: q.isError ? 'var(--alerta)' : 'var(--erro)', color: 'var(--tinta-gelo)' }} aria-hidden="true">
            {q.isError ? '!' : qtd > 99 ? '99+' : qtd}
          </span>
        )}
      </button>
      {aberto && (
        <div ref={painel} className="painel-flutuante absolute right-0 top-[calc(100%+6px)] z-50 w-[min(360px,calc(100vw-24px))]" role="dialog" aria-label="Alertas em aberto">
          <p className="px-2 pb-2 text-xs font-semibold" style={{ color: 'var(--texto-suave)' }}>
            Alertas em aberto
          </p>
          {q.isError ? (
            <p className="aviso aviso-alerta">Não foi possível carregar os alertas agora. Tente de novo em instantes.</p>
          ) : q.isPending ? (
            <div className="flex flex-col gap-2 p-1" aria-hidden="true">
              <span className="esqueleto block h-10" />
              <span className="esqueleto block h-10" />
            </div>
          ) : qtd === 0 ? (
            <p className="px-2 py-4 text-sm" style={{ color: 'var(--texto-apagado)' }}>
              Nenhum alerta em aberto.
            </p>
          ) : (
            <ul className="max-h-[60vh] overflow-y-auto">
              {abertos.slice(0, 12).map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setAberto(false)
                      navigate(`/clientes/${a.clienteId}`)
                    }}
                    className="flex w-full flex-col gap-0.5 rounded-[var(--raio-campo)] px-2 py-2 text-left hover:bg-white/5"
                  >
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      <span className={`selo ${a.gravidade === 'VERMELHO' ? 'selo-erro' : a.gravidade === 'AMARELO' ? 'selo-alerta' : 'selo-sucesso'}`}>{a.gravidade === 'VERMELHO' ? 'Crítico' : a.gravidade === 'AMARELO' ? 'Atenção' : 'Normal'}</span>
                      <span className="truncate">{nomes.get(a.clienteId) ?? 'Cliente'}</span>
                    </span>
                    <span className="text-xs" style={{ color: 'var(--texto-suave)' }}>
                      {a.descricao}
                    </span>
                    <span className="text-[11px]" style={{ color: 'var(--texto-apagado)' }}>
                      {formatarDataHora(a.data)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ conta
function MenuConta() {
  const { usuario, sair } = useSessao()
  const [aberto, setAberto] = useState(false)
  const botao = useRef<HTMLButtonElement>(null)
  const painel = useRef<HTMLDivElement>(null)
  usePainel(aberto, () => setAberto(false), botao, painel)
  const departamento = usuario.departamento ?? usuario.cargo ?? usuario.email
  return (
    <div className="relative">
      <button
        ref={botao}
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        className="flex min-h-[var(--alvo-toque)] items-center gap-2 rounded-[var(--raio-campo)] px-1.5 hover:bg-white/[0.08] md:pr-2"
      >
        <Avatar nome={usuario.nome} temFoto={usuario.temFoto} />
        <span className="sr-only xl:hidden">Conta de {usuario.nome}</span>
        <span className="hidden min-w-0 flex-col text-left xl:flex">
          <span className="max-w-[160px] truncate text-[13px] font-semibold text-white">{usuario.nome}</span>
          <span className="max-w-[160px] truncate text-[11px]" style={{ color: 'var(--texto-apagado)' }}>
            {departamento}
          </span>
        </span>
        <ChevronDown className="hidden h-4 w-4 md:block" style={{ color: 'var(--texto-apagado)' }} aria-hidden="true" />
      </button>
      {aberto && (
        <div ref={painel} className="painel-flutuante absolute right-0 top-[calc(100%+6px)] z-50 w-64">
          <div className="px-2 py-2 text-left">
            <p className="truncate text-sm font-semibold">{usuario.nome}</p>
            <p className="truncate text-xs" style={{ color: 'var(--texto-apagado)' }}>
              {departamento}
            </p>
            <p className="truncate text-xs" style={{ color: 'var(--texto-apagado)' }}>
              {usuario.email}
            </p>
          </div>
          <button type="button" onClick={() => void sair()} className="botao botao-secundario mt-1 w-full">
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sair
          </button>
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ filtros
function Select({ label, valor, onChange, opcoes }: { label: string; valor: string; onChange: (v: string) => void; opcoes: { valor: string; label: string }[] }) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col">
      <label htmlFor={id} className="rotulo-campo">
        {label}
      </label>
      <select id={id} value={valor} onChange={(e) => onChange(e.target.value)} className="campo">
        <option value="">Todos</option>
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

function PosicaoEFiltros({ filtrosAbertos, alternar, filtrosAtivos }: { filtrosAbertos: boolean; alternar: () => void; filtrosAtivos: number }) {
  const { filtros, atualizarFiltro, opcoes } = useFiltros()
  const id = useId()
  return (
    <div className="flex min-w-0 items-center gap-2">
      <label htmlFor={id} className="hidden whitespace-nowrap text-xs font-semibold sm:inline" style={{ color: 'var(--texto-suave)' }}>
        Posição da carteira
      </label>
      <select id={id} aria-label="Posição da carteira" value={filtros.semanaRef ?? ''} onChange={(e) => atualizarFiltro('semanaRef', e.target.value || null)} className="campo w-auto min-w-[9.5rem]">
        {opcoes.semanas.length === 0 && <option value="">Sem posições</option>}
        {[...opcoes.semanas].reverse().map((s) => (
          <option key={s} value={s}>
            {formatarData(s)}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={alternar}
        aria-expanded={filtrosAbertos}
        aria-controls="painel-filtros"
        aria-label={filtrosAtivos > 0 ? `Filtros (${filtrosAtivos} ativo${filtrosAtivos > 1 ? 's' : ''})` : 'Filtros'}
        className="botao botao-secundario flex-shrink-0"
      >
        <Filter className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Filtros</span>
        {filtrosAtivos > 0 && <span className="selo selo-info">{filtrosAtivos}</span>}
      </button>
    </div>
  )
}

/**
 * Cabeçalho do Padrão Visual V26 (60px, fixo): caminho "Sistema / Módulo /
 * Tela"; à direita a posição da carteira e os filtros (valem para todas as
 * telas), a busca Ctrl+K, o sino de alertas e a conta. No celular: botão do
 * menu, logo branco, lupa, sino e foto; posição e filtros numa linha abaixo.
 */
export default function Topbar({ aoAbrirMenu, menuAberto, secaoAtual }: { aoAbrirMenu: () => void; menuAberto: boolean; secaoAtual: string }) {
  const { filtros, atualizarFiltro, limparFiltros, opcoes } = useFiltros()
  const local = useLocation()
  const [filtrosAbertos, setFiltrosAbertos] = useState(false)
  const [busca, setBusca] = useState(false)
  const filtrosAtivos = Object.entries(filtros).filter(([chave, v]) => chave !== 'semanaRef' && v).length
  const { modulo, tela } = caminhoDaTela(local.pathname, secaoAtual)

  useEffect(() => {
    const atalho = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setBusca(true)
      }
    }
    document.addEventListener('keydown', atalho)
    return () => document.removeEventListener('keydown', atalho)
  }, [])

  const alternarFiltros = () => setFiltrosAbertos((v) => !v)
  const fecharBusca = useCallback(() => setBusca(false), [])
  let painelFiltros: ReactNode = null
  if (filtrosAbertos) {
    painelFiltros = (
      <div id="painel-filtros" className="sem-impressao border-b px-4 py-4 sm:px-6" style={{ borderColor: 'rgba(255,255,255,.08)', background: 'color-mix(in srgb, var(--fundo) 92%, transparent)', backdropFilter: 'blur(12px)' }}>
        <div className="mx-auto grid max-w-[var(--largura-maxima)] grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <Select label="Carteira" valor={filtros.carteiraId ?? ''} onChange={(v) => atualizarFiltro('carteiraId', v || null)} opcoes={opcoes.carteiras.map((c) => ({ valor: c.id, label: c.apartada ? `${c.nome} (apartada)` : c.nome }))} />
          <Select label="Plataforma" valor={filtros.plataformaId ?? ''} onChange={(v) => atualizarFiltro('plataformaId', v || null)} opcoes={opcoes.plataformas.map((p) => ({ valor: p.id, label: p.nome }))} />
          <Select label="Gerente" valor={filtros.gerenteId ?? ''} onChange={(v) => atualizarFiltro('gerenteId', v || null)} opcoes={opcoes.gerentes.map((g) => ({ valor: g.id, label: g.nome }))} />
          <Select label="Grupo econômico" valor={filtros.grupoEconomicoId ?? ''} onChange={(v) => atualizarFiltro('grupoEconomicoId', v || null)} opcoes={opcoes.grupos.map((g) => ({ valor: g.id, label: g.nome }))} />
          <Select label="Cliente" valor={filtros.clienteId ?? ''} onChange={(v) => atualizarFiltro('clienteId', v || null)} opcoes={opcoes.clientes.map((c) => ({ valor: c.id, label: `${c.nome} — ${formatarDocumento(c.cnpj)}` }))} />
          <Select
            label="Status"
            valor={filtros.status ?? ''}
            onChange={(v) => atualizarFiltro('status', (v || null) as never)}
            opcoes={[
              { valor: 'NORMAL', label: 'Normal' },
              { valor: 'MONITORAMENTO', label: 'Monitoramento' },
              { valor: 'SAIDA_DE_RISCO', label: 'Saída de Risco' },
              { valor: 'RECUPERACAO_DE_CREDITO', label: 'Recuperação de Crédito' },
              { valor: 'JURIDICO', label: 'Jurídico' },
            ]}
          />
          <Select
            label="Prioridade"
            valor={filtros.prioridade ?? ''}
            onChange={(v) => atualizarFiltro('prioridade', (v || null) as never)}
            opcoes={[
              { valor: 'ALTA', label: 'Alta' },
              { valor: 'MEDIA', label: 'Média' },
              { valor: 'BAIXA', label: 'Baixa' },
            ]}
          />
          <Select label="Setor" valor={filtros.setor ?? ''} onChange={(v) => atualizarFiltro('setor', v || null)} opcoes={opcoes.setores.map((s) => ({ valor: s, label: s }))} />
          <Select label="Ramo de atividade" valor={filtros.ramoAtividade ?? ''} onChange={(v) => atualizarFiltro('ramoAtividade', v || null)} opcoes={opcoes.ramos.map((r) => ({ valor: r, label: r }))} />
          <Select label="Produto" valor={filtros.produto ?? ''} onChange={(v) => atualizarFiltro('produto', v || null)} opcoes={opcoes.produtos.map((p) => ({ valor: p, label: p }))} />
          <div className="flex items-end">
            <button type="button" onClick={limparFiltros} disabled={filtrosAtivos === 0} className="botao botao-secundario w-full">
              <X className="h-4 w-4" aria-hidden="true" /> Limpar filtros
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="sem-impressao fixed inset-x-0 top-0 z-30 md:left-[76px] lg:left-[var(--largura-menu)]">
      <header className="cabecalho">
        {/* Celular: menu, logo branco */}
        <button type="button" className={`${botaoIcone} -ml-2 md:hidden`} onClick={aoAbrirMenu} aria-label="Abrir menu" aria-expanded={menuAberto} aria-controls="menu-gaveta">
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
        <img src="/marca/everblue-logo-v2.png" alt="Everblue Grupo" className="h-7 w-[110px] object-contain object-left brightness-0 invert md:hidden" />

        {/* Caminho da tela */}
        <nav aria-label="Você está em" className="hidden min-w-0 md:block">
          <ol className="flex min-w-0 items-center gap-1.5 truncate">
            <li>{SISTEMA}</li>
            <li aria-hidden="true">/</li>
            <li className="truncate">{modulo}</li>
            <li aria-hidden="true">/</li>
            <li className="truncate" aria-current="page">
              <b>{tela}</b>
            </li>
          </ol>
        </nav>

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <div className="hidden xl:block">
            <PosicaoEFiltros filtrosAbertos={filtrosAbertos} alternar={alternarFiltros} filtrosAtivos={filtrosAtivos} />
          </div>
          <button type="button" onClick={() => setBusca(true)} className="botao botao-secundario hidden md:inline-flex" aria-keyshortcuts="Control+K">
            <Search className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only xl:not-sr-only">Buscar</span>
            <kbd className="hidden rounded-md border px-1.5 py-0.5 font-[family-name:var(--font-mono)] text-[11px] xl:inline" style={{ borderColor: 'var(--linha)', color: 'var(--texto-apagado)' }}>
              Ctrl K
            </kbd>
          </button>
          <button type="button" onClick={() => setBusca(true)} className={`${botaoIcone} md:hidden`} aria-label="Buscar">
            <Search className="h-5 w-5" aria-hidden="true" />
          </button>
          <Notificacoes />
          <MenuConta />
        </div>
      </header>

      {/* Abaixo de 1280px: posição e filtros numa segunda linha */}
      <div className="cabecalho h-auto min-h-[var(--altura-cabecalho)] xl:hidden">
        <PosicaoEFiltros filtrosAbertos={filtrosAbertos} alternar={alternarFiltros} filtrosAtivos={filtrosAtivos} />
      </div>

      {painelFiltros}
      {busca && <BuscaRapida aoFechar={fecharBusca} />}
    </div>
  )
}
