import { useMutation, useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { esquemaLoginEmergencia } from '@monitoramento/dominio'
import { AlertTriangle, LockKeyhole, Loader2 } from 'lucide-react'
import { EstruturaLogin, LembreteSeguranca, SeloHomologacao } from '../components/login/EstruturaLogin'
import { SUPORTE } from '../components/login/suporte'
import { consultas } from '../consultas'
import { ErroApi } from '../api/cliente'
import { sessaoRepository } from '../repositories'

/** Mesmas regras da API (dominio/esquemas), sem o destino (fixo em '/'). */
const esquemaFormEmergencia = esquemaLoginEmergencia.omit({ destino: true })
type FormEmergencia = z.output<typeof esquemaFormEmergencia>

/** Acesso de emergência — sem link a partir de lugar nenhum. Existe para
 * quando o Entra ID ou a Intranet estiverem fora do ar; cada uso é auditado. */
export default function LoginEmergencia() {
  const modo = useQuery(consultas.modoAutenticacao())
  const { register, handleSubmit, formState } = useForm<FormEmergencia>({
    resolver: zodResolver(esquemaFormEmergencia),
    defaultValues: { email: '', senha: '' },
  })
  const entrada = useMutation({
    mutationFn: ({ email, senha }: FormEmergencia) => sessaoRepository.entrarEmergencia(email, senha, '/'),
    onSuccess: ({ destino }) => window.location.replace(destino),
  })
  const enviando = entrada.isPending || entrada.isSuccess
  const erro =
    formState.errors.email?.message ??
    formState.errors.senha?.message ??
    (entrada.error ? (entrada.error instanceof ErroApi ? entrada.error.message : 'Não foi possível entrar.') : null)
  const entrar = handleSubmit((dados) => entrada.mutate(dados))

  return (
    <EstruturaLogin subtitulo="Acesso de emergência — uso restrito ao administrador. Toda entrada por aqui é auditada.">
      <SeloHomologacao visivel={modo.isSuccess && modo.data.homologacao} />
      <form onSubmit={(e) => void entrar(e)} noValidate className="grid gap-4">
        <div>
          <label htmlFor="email" className="rotulo-campo">
            E-mail
          </label>
          <input id="email" type="email" {...register('email')} aria-invalid={Boolean(formState.errors.email)} autoComplete="username" required className="campo" />
        </div>
        <div>
          <label htmlFor="senha" className="rotulo-campo">
            Senha da conta de emergência
          </label>
          <input id="senha" type="password" {...register('senha')} aria-invalid={Boolean(formState.errors.senha)} autoComplete="current-password" required className="campo" />
        </div>
        {erro && (
          <p className="aviso aviso-alerta" role="alert">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
            <span>
              {erro} Se continuar, fale com {SUPORTE}.
            </span>
          </p>
        )}
        <button type="submit" disabled={enviando} className="botao botao-primario w-full">
          {enviando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LockKeyhole className="h-4 w-4" aria-hidden="true" />}
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
      <LembreteSeguranca endereco={modo.isSuccess ? modo.data.endereco : null} />
    </EstruturaLogin>
  )
}
