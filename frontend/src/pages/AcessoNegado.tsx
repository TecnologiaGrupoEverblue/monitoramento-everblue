import { useQuery } from '@tanstack/react-query'
import { ShieldX } from 'lucide-react'
import { consultas } from '../consultas'
import { EstruturaLogin, LembreteSeguranca } from '../components/login/EstruturaLogin'
import { SUPORTE } from '../components/login/suporte'

/** Motivo da recusa pelo cadastro — escolhido por CÓDIGO fixo vindo na URL,
 * nunca por texto ou dado da pessoa. */
const MOTIVOS: Record<string, { titulo: string; texto: string }> = {
  nao_cadastrado: {
    titulo: 'Você ainda não está cadastrado',
    texto: 'Sua conta Microsoft entrou, mas não há cadastro dela no Controle de Acessos da Intranet. Peça ao suporte o cadastro e a liberação do Monitoramento.',
  },
  inativo: {
    titulo: 'Seu acesso está bloqueado',
    texto: 'Seu cadastro no Monitoramento está bloqueado. Peça ao suporte a reativação, se ainda precisar do sistema.',
  },
  sem_acesso: {
    titulo: 'Sem acesso ao Monitoramento',
    texto: 'Seu cadastro existe, mas o Monitoramento não está liberado para você no Controle de Acessos da Intranet. Peça a liberação ao suporte.',
  },
}

const ATENDIMENTO = /^[A-Za-z0-9-]{8,64}$/

export default function AcessoNegado() {
  const modo = useQuery(consultas.modoAutenticacao())
  const parametros = new URLSearchParams(window.location.search)
  const motivo = MOTIVOS[parametros.get('motivo') ?? ''] ?? MOTIVOS.sem_acesso
  const bruto = parametros.get('atendimento') ?? ''
  const atendimento = ATENDIMENTO.test(bruto) ? bruto : null
  const assunto = encodeURIComponent(`Monitoramento — solicitação de acesso${atendimento ? ` (atendimento ${atendimento})` : ''}`)
  const corpo = encodeURIComponent(
    `Olá, preciso de acesso ao Monitoramento Everblue.\n\nMotivo exibido: ${motivo.titulo}.${atendimento ? `\nCódigo de atendimento: ${atendimento}` : ''}\n\nNome:\nDepartamento:\n`,
  )

  return (
    <EstruturaLogin subtitulo="Acesso não autorizado">
      <div className="aviso aviso-alerta" role="alert">
        <ShieldX className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-semibold">{motivo.titulo}</p>
          <p>{motivo.texto}</p>
        </div>
      </div>
      {atendimento && (
        <p className="text-xs" style={{ color: 'var(--texto-apagado)' }}>
          Código de atendimento: <span className="font-[family-name:var(--font-mono)] break-all" style={{ color: 'var(--texto-suave)' }}>{atendimento}</span>
        </p>
      )}
      <a className="botao botao-primario w-full" href={`mailto:${SUPORTE}?subject=${assunto}&body=${corpo}`}>
        Solicitar acesso ao suporte
      </a>
      <a className="botao botao-secundario w-full" href="/login">
        Voltar à entrada
      </a>
      <LembreteSeguranca endereco={modo.isSuccess ? modo.data.endereco : null} />
    </EstruturaLogin>
  )
}
