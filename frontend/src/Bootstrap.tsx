import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import App from './App'
import { ErroApi } from './api/cliente'
import { consultas } from './consultas'
import { DrillDownProvider } from './contexts/DrillDownContext'
import { FiltrosProvider } from './contexts/FiltrosContext'
import { SessaoProvider } from './contexts/SessaoContext'
import LoginEmergencia from './pages/LoginEmergencia'
import Login from './pages/Login'
import AcessoNegado from './pages/AcessoNegado'
import { Carregando, ErroCarga } from './components/ui/EstadoCarga'
import { GuardaSessao } from './sessao/GuardaSessao'
import { irParaLogin } from './sessao/sessao'

const ROTAS_PUBLICAS = ['/login', '/entrar/emergencia', '/acesso-negado']

function AreaAutenticada() {
  const sessao = useQuery(consultas.sessao())
  const usuario = sessao.data ?? null
  const semSessao = sessao.error instanceof ErroApi && (sessao.error.status === 401 || sessao.error.status === 403)
  const erro = sessao.error && !semSessao ? sessao.error.message : null

  useEffect(() => {
    if (!semSessao || !(sessao.error instanceof ErroApi)) return
    // Sessão que existia e caiu (inatividade): login com o aviso. Sem sessão
    // nenhuma (primeira visita): login sem aviso.
    void irParaLogin(sessao.error.codigo)
  }, [semSessao, sessao.error])

  if (erro) {
    return (
      <div className="tela-cheia flex items-center justify-center p-6 text-center">
        <div className="max-w-md text-left">
          <ErroCarga titulo="Não foi possível carregar o Monitoramento." erro={new Error(erro)} aoTentarDeNovo={() => window.location.reload()} />
        </div>
      </div>
    )
  }

  if (!usuario) {
    return (
      // Esqueleto da própria estrutura (menu, cabeçalho e conteúdo) enquanto a sessão carrega.
      <div className="tela-cheia flex" role="status">
        <span className="sr-only">Carregando o Monitoramento…</span>
        <div className="menu-lateral hidden md:flex" aria-hidden="true" />
        <div className="flex min-w-0 flex-1 flex-col" aria-hidden="true">
          <div className="cabecalho">
            <span className="esqueleto block h-4 w-64 max-w-full" />
          </div>
          <div className="mx-auto w-full max-w-[var(--largura-maxima)] px-4 py-6 sm:px-6">
            <Carregando forma="tela" texto="" />
          </div>
        </div>
      </div>
    )
  }

  return (
    <SessaoProvider usuario={usuario}>
      <GuardaSessao />
      <FiltrosProvider>
        <DrillDownProvider>
          <App />
        </DrillDownProvider>
      </FiltrosProvider>
    </SessaoProvider>
  )
}

export default function Bootstrap() {
  const publica = ROTAS_PUBLICAS.includes(window.location.pathname)
  return (
    <BrowserRouter>
      {publica ? (
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/entrar/emergencia" element={<LoginEmergencia />} />
          <Route path="/acesso-negado" element={<AcessoNegado />} />
        </Routes>
      ) : (
        <AreaAutenticada />
      )}
    </BrowserRouter>
  )
}
