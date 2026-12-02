/**
 * Guarda da sessão (1.7.1), montada uma vez no topo da área autenticada.
 * Além do 401 de qualquer chamada (tratado no cliente HTTP), confere a
 * sessão no servidor:
 *   - a cada 15 minutos (revalidação, como a Intranet);
 *   - ao voltar para a aba (notebook acordou, outra janela) — no máximo uma
 *     vez a cada 30 s.
 * A conferência não conta como uso: quem só deixa a tela aberta sai depois
 * do limite sem uso (60 min).
 */
import { useEffect, useRef } from 'react'
import { conferirSessao, estaSaindo, irParaLoginSessaoExpirada } from './sessao'

export const REVALIDAR_MS = 15 * 60_000
const INTERVALO_MINIMO_AO_VOLTAR_MS = 30_000

export function GuardaSessao() {
  const ultima = useRef(0)
  useEffect(() => {
    const conferir = async () => {
      if (estaSaindo()) return
      ultima.current = Date.now()
      if ((await conferirSessao()) === 'CAIU') await irParaLoginSessaoExpirada()
    }
    const aoVoltar = () => {
      if (document.visibilityState === 'visible' && Date.now() - ultima.current >= INTERVALO_MINIMO_AO_VOLTAR_MS) void conferir()
    }
    const timer = window.setInterval(() => void conferir(), REVALIDAR_MS)
    document.addEventListener('visibilitychange', aoVoltar)
    window.addEventListener('focus', aoVoltar)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', aoVoltar)
      window.removeEventListener('focus', aoVoltar)
    }
  }, [])
  return null
}
