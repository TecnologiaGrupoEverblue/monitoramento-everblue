import { useCallback, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import AvisoErros from '../ui/AvisoErros'
import AvisoIntranet from '../ui/AvisoIntranet'
import { secaoDe } from './navegacao'
import Sidebar from './Sidebar'
import Topbar from './Topbar'

/** Estrutura do Padrão Visual V26: menu lateral de rótulos embaixo (88px;
 * 76px no tablet; gaveta no celular), cabeçalho fixo de 60px (mais uma linha
 * com posição e filtros abaixo de 1280px), conteúdo até 1600px com 24px de
 * respiro e entrada da tela do desfocado para o nítido. */
const ANO = new Date().getFullYear()

export default function Layout() {
  const [menuAberto, setMenuAberto] = useState(false)
  const local = useLocation()
  // Seção marcada no menu: a da rota atual; na ficha do cliente continua a de
  // onde a pessoa veio (e o caminho do cabeçalho mostra essa origem).
  const secaoDaRota = secaoDe(local.pathname)
  const [secaoAnterior, setSecaoAnterior] = useState('/')
  if (secaoDaRota && secaoDaRota !== secaoAnterior) setSecaoAnterior(secaoDaRota)
  const secaoAtual = secaoDaRota ?? secaoAnterior
  const fecharMenu = useCallback(() => setMenuAberto(false), [])

  return (
    <div className="relative min-h-dvh overflow-x-hidden">
      <a href="#conteudo" className="sr-only-foco botao botao-secundario fixed left-2 top-2 z-[80]">
        Pular para o conteúdo
      </a>
      <Sidebar aberto={menuAberto} aoFechar={fecharMenu} secaoAtual={secaoAtual} />
      <Topbar aoAbrirMenu={() => setMenuAberto(true)} menuAberto={menuAberto} secaoAtual={secaoAtual} />
      <main id="conteudo" tabIndex={-1} className="relative z-10 min-h-dvh min-w-0 pt-[calc(var(--altura-cabecalho)*2)] outline-none md:ml-[76px] lg:ml-[var(--largura-menu)] xl:pt-[var(--altura-cabecalho)]">
        <AvisoIntranet variante="sistema" />
        <div key={local.pathname} className="entrada-tela mx-auto min-h-[calc(100dvh-var(--altura-cabecalho))] min-w-0 max-w-[var(--largura-maxima)] px-4 py-6 sm:px-6">
          <Outlet />
        </div>
        <footer className="sem-impressao mt-8 border-t" style={{ borderColor: 'var(--linha)' }}>
          <div className="mx-auto flex max-w-[var(--largura-maxima)] flex-col items-center justify-between gap-2 px-4 py-4 text-xs sm:flex-row sm:px-6" style={{ color: 'var(--texto-apagado)' }}>
            <span>© {ANO} everblue. Todos os direitos reservados.</span>
            <span>Monitoramento do FIDC · uso interno</span>
          </div>
        </footer>
      </main>
      <AvisoErros />
    </div>
  )
}
