import { useEffect, useRef, type CSSProperties } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { LogOut, X } from 'lucide-react'
import { useSessao } from '../../contexts/SessaoContext'
import { Avatar } from './Avatar'
import { GRUPOS, itensVisiveis, type ItemMenu } from './navegacao'

const BRASAO = { '--brasao': 'url(/marca/everblue-brasao-escudo.png)' } as CSSProperties

/**
 * Menu lateral do Padrão Visual V26: ícone com o nome embaixo (88px; 76px no
 * tablet), brasão branco no topo na altura do cabeçalho (leva ao Início),
 * linhas finas entre Dia a dia / Negócios / Administração e Parâmetros fixo
 * no rodapé. No celular vira gaveta, com o logo completo branco e quem está
 * conectado. Só mostra o que a pessoa pode abrir (o servidor também recusa).
 */
export default function Sidebar({ aberto, aoFechar, secaoAtual }: { aberto: boolean; aoFechar: () => void; secaoAtual: string }) {
  const { usuario, sair } = useSessao()
  const local = useLocation()
  const itens = itensVisiveis(usuario.acessoGestao)
  const doMeio = itens.filter((i) => !i.rodape)
  const rodape = itens.filter((i) => i.rodape)
  const gaveta = useRef<HTMLElement>(null)

  // Fecha a gaveta ao navegar.
  useEffect(() => {
    aoFechar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [local.pathname])

  // Gaveta aberta: trava a rolagem, foco entra, Esc fecha.
  useEffect(() => {
    if (!aberto) return
    const anterior = document.activeElement as HTMLElement | null
    document.body.style.overflow = 'hidden'
    gaveta.current?.focus()
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar()
    document.addEventListener('keydown', tecla)
    return () => {
      document.body.style.overflow = ''
      document.removeEventListener('keydown', tecla)
      anterior?.focus?.()
    }
  }, [aberto, aoFechar])

  const itemTrilho = (item: ItemMenu) => {
    const Icone = item.icone
    const ativo = item.rota === secaoAtual
    return (
      <NavLink
        key={item.rota}
        to={item.rota}
        end={item.rota === '/'}
        title={item.nome}
        aria-label={item.nome}
        aria-current={ativo ? 'page' : undefined}
        data-ativo={ativo || undefined}
        className={`menu-item ${ativo ? 'ativo' : ''}`}
      >
        <Icone aria-hidden="true" />
        <span>{item.curto}</span>
      </NavLink>
    )
  }

  return (
    <>
      {/* Trilho: tablet e computador */}
      <aside className="menu-lateral sem-impressao fixed inset-y-0 left-0 z-40 hidden md:flex" style={BRASAO} aria-label="Menu">
        <div className="menu-logo">
          <NavLink to="/" aria-label="Início — Dashboard Executivo" title="Início">
            <span className="brasao block" />
          </NavLink>
        </div>
        <nav className="menu-lista" aria-label="Menu principal">
          {GRUPOS.map((grupo, i) => {
            const doGrupo = doMeio.filter((it) => it.grupo === grupo)
            if (doGrupo.length === 0) return null
            return (
              <div key={grupo} className="contents" role="group" aria-label={grupo}>
                {i > 0 && <span className="menu-divisao" aria-hidden="true" />}
                {doGrupo.map(itemTrilho)}
              </div>
            )
          })}
        </nav>
        {rodape.length > 0 && (
          <nav className="menu-rodape" aria-label="Configurações">
            {rodape.map(itemTrilho)}
          </nav>
        )}
      </aside>

      {/* Gaveta: celular */}
      {aberto && <div className="fixed inset-0 z-40 bg-black/60 md:hidden" onClick={aoFechar} aria-hidden="true" />}
      <aside
        id="menu-gaveta"
        ref={gaveta}
        tabIndex={-1}
        aria-label="Menu"
        aria-hidden={!aberto}
        inert={!aberto}
        className={`sem-impressao fixed inset-y-0 left-0 z-50 flex w-[min(300px,86vw)] flex-col outline-none transition-transform duration-300 md:hidden ${aberto ? 'translate-x-0' : '-translate-x-full'}`}
        style={{ background: 'linear-gradient(180deg, var(--menu-topo), var(--menu-base))', boxShadow: aberto ? 'var(--sombra-painel)' : undefined }}
      >
        <div className="flex h-[var(--altura-cabecalho)] items-center justify-between border-b px-4" style={{ borderColor: 'rgba(255,255,255,.08)' }}>
          <NavLink to="/" aria-label="Início — Dashboard Executivo">
            <img src="/marca/everblue-logo-v2.png" alt="Everblue Grupo" className="h-9 w-[150px] object-contain object-left brightness-0 invert" />
          </NavLink>
          <button type="button" onClick={aoFechar} className="flex h-11 w-11 items-center justify-center rounded-[var(--raio-campo)] text-white hover:bg-white/10" aria-label="Fechar menu">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="flex items-center gap-3 border-b px-4 py-3" style={{ borderColor: 'rgba(255,255,255,.08)' }}>
          <Avatar nome={usuario.nome} temFoto={usuario.temFoto} tamanho={40} />
          <div className="min-w-0 text-left">
            <p className="truncate text-sm font-semibold">{usuario.nome}</p>
            <p className="truncate text-xs" style={{ color: 'var(--texto-apagado)' }}>
              {usuario.departamento ?? usuario.cargo ?? usuario.email}
            </p>
          </div>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2" aria-label="Menu principal (celular)">
          {GRUPOS.map((grupo) => {
            const doGrupo = itens.filter((it) => it.grupo === grupo)
            if (doGrupo.length === 0) return null
            return (
              <div key={grupo} className="py-1">
                <p className="px-2 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--texto-apagado)' }}>
                  {grupo}
                </p>
                {doGrupo.map((item) => {
                  const Icone = item.icone
                  const ativo = item.rota === secaoAtual
                  return (
                    <NavLink
                      key={item.rota}
                      to={item.rota}
                      end={item.rota === '/'}
                      aria-current={ativo ? 'page' : undefined}
                      data-ativo={ativo || undefined}
                      className={`flex min-h-[var(--alvo-toque)] items-center gap-3 rounded-[var(--raio-campo)] border border-transparent px-3 text-sm font-semibold ${ativo ? 'ativo' : 'text-white/80 hover:bg-white/[0.08] hover:text-white'}`}
                    >
                      <Icone className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                      {item.nome}
                    </NavLink>
                  )
                })}
              </div>
            )
          })}
        </nav>
        <div className="border-t p-3" style={{ borderColor: 'rgba(255,255,255,.09)' }}>
          <button type="button" onClick={() => void sair()} className="botao botao-secundario w-full">
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sair
          </button>
        </div>
      </aside>
    </>
  )
}
