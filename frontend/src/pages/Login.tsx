import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Loader2, ShieldCheck } from 'lucide-react'
import { Navigate } from 'react-router-dom'
import { MOTIVOS_ACESSO_NEGADO } from '@monitoramento/dominio'
import AvisoIntranet from '../components/ui/AvisoIntranet'
import { EstruturaLogin, LembreteSeguranca, SeloHomologacao } from '../components/login/EstruturaLogin'
import { SUPORTE } from '../components/login/suporte'
import { consultas } from '../consultas'

/** Mensagens escolhidas por CHAVE — nunca um texto recebido pela URL. Todas
 * dizem o que fazer e citam o suporte (padrão V26). */
const MENSAGENS: Record<string, string> = {
  entra_indisponivel: 'A Microsoft não respondeu agora. Aguarde um instante e tente de novo.',
  expirado: 'Sua sessão expirou. Entre novamente para continuar.',
  renovacao: 'Sua sessão expirou. Entre novamente para continuar.',
  recusado: 'A entrada com a Microsoft foi cancelada ou recusada. Tente de novo.',
  invalido: 'Não foi possível confirmar sua conta Microsoft: ela não está vinculada a um cadastro da Everblue. Tente de novo.',
  intranet_indisponivel: 'Não foi possível confirmar seu acesso na Intranet agora. Aguarde um instante e tente de novo.',
  nao_configurado: 'A entrada com a Microsoft ainda não foi configurada neste ambiente.',
}

function destinoSeguro(valor: string | null): string {
  if (!valor || !valor.startsWith('/') || valor.startsWith('//') || valor.includes('\\') || [...valor].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return '/'
  return valor
}

/** Escudo com check (nunca a bandeira do Windows nem logotipo de terceiros). */
export default function Login() {
  const parametros = new URLSearchParams(window.location.search)
  const codigo = parametros.get('erro') ?? ''
  const erro = MENSAGENS[codigo] ?? null
  const destino = destinoSeguro(parametros.get('destino'))
  const [conectando, setConectando] = useState(false)
  const sessao = useQuery(consultas.sessao())
  const modo = useQuery(consultas.modoAutenticacao())
  const verificando = sessao.isPending || modo.isPending
  const entraDisponivel = modo.isSuccess ? modo.data.entraDisponivel : false

  // Já autenticado? Vai direto ao destino.
  useEffect(() => {
    if (sessao.isSuccess) window.location.replace(destino)
  }, [sessao.isSuccess, destino])

  // Recusa pelo cadastro (link antigo): a tela própria explica o motivo.
  if ((MOTIVOS_ACESSO_NEGADO as readonly string[]).includes(codigo)) return <Navigate to={`/acesso-negado?motivo=${codigo}`} replace />

  const entrar = () => {
    if (conectando) return
    setConectando(true)
    window.location.assign(`/entrar/entra?destino=${encodeURIComponent(destino)}`)
  }

  return (
    <EstruturaLogin subtitulo="Comitê de Monitoramento do FIDC">
      <SeloHomologacao visivel={modo.isSuccess && modo.data.homologacao} />
      <AvisoIntranet variante="login" />
      {erro && (
        <p className="aviso aviso-alerta" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
          <span>
            {erro} Se continuar, fale com {SUPORTE}.
          </span>
        </p>
      )}
      {modo.isError && (
        <p className="aviso aviso-alerta" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
          <span>Não foi possível verificar a entrada agora. Recarregue a página em instantes. Se continuar, fale com {SUPORTE}.</span>
        </p>
      )}
      {verificando ? (
        <div role="status">
          <span className="sr-only">Verificando sua sessão…</span>
          <span className="esqueleto block h-12" aria-hidden="true" />
        </div>
      ) : modo.isSuccess && !entraDisponivel ? (
        <p className="aviso aviso-alerta" role="status">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
          <span>
            {MENSAGENS.nao_configurado} Fale com {SUPORTE}.
          </span>
        </p>
      ) : modo.isSuccess ? (
        <button type="button" className="botao-microsoft" onClick={entrar} disabled={conectando} aria-busy={conectando}>
          {conectando ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
          {conectando ? 'Conectando à Microsoft…' : 'Entrar com Microsoft'}
        </button>
      ) : null}
      <LembreteSeguranca endereco={modo.isSuccess ? modo.data.endereco : null} />
    </EstruturaLogin>
  )
}
