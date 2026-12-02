/**
 * Envio do Mapa de Garantias (1.7.0): gerar a prévia, conferir o PDF, aprovar
 * e acompanhar o envio, que roda em segundo plano no servidor (a tela não
 * espera: o andamento é atualizado sozinho enquanto houver e-mail na fila).
 * Sem janela de confirmação: a confirmação do envio aparece na própria linha.
 */
import { useState } from 'react'
import { CheckCircle2, FileText, RefreshCw, Send, Trash2 } from 'lucide-react'
import type { MapaCalculado, PreviaMapa } from '../../models/types'
import { mapaGarantiasRepository } from '../../repositories'

const dataHora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }) : '—'

export function PainelEnvioMapa({
  previa,
  calculado,
  podeEditar,
  envioLigado,
  ocupado,
  executar,
}: {
  previa: PreviaMapa | null
  calculado: MapaCalculado | null
  podeEditar: boolean
  envioLigado: boolean
  ocupado: boolean
  executar: <T>(f: () => Promise<T>, sucesso: string | ((r: T) => { tipo: 'normal' | 'atencao'; texto: string })) => Promise<boolean>
}) {
  const [confirmando, setConfirmando] = useState(false)
  const temMapa = Boolean(calculado && calculado.linhas.length > 0)
  const aguardando = previa?.status === 'AGUARDANDO'
  const fila = previa?.status === 'APROVADA' ? previa.fila : null
  const enviando = Boolean(fila && fila.pendentes > 0)
  // Nunca "Enviado" quando nada saiu (e-mail desligado no servidor).
  const situacaoEnvio = !fila
    ? { texto: '', classe: '' }
    : enviando
      ? { texto: 'Enviando', classe: 'selo-info' }
      : fila.falhas > 0
        ? { texto: 'Enviado com falhas', classe: 'selo-erro' }
        : fila.enviados === 0
          ? { texto: 'Não enviado', classe: 'selo-alerta' }
          : fila.naoEnviados > 0
            ? { texto: 'Enviado em parte', classe: 'selo-alerta' }
            : { texto: 'Enviado', classe: 'selo-sucesso' }

  const gerar = (
    <button
      type="button"
      className="botao botao-primario inline-flex items-center gap-2"
      disabled={!podeEditar || ocupado || !temMapa || enviando}
      onClick={() =>
        void executar(mapaGarantiasRepository.gerarPrevia, (r) => ({
          tipo: 'normal',
          texto: `Prévia gerada: ${r.clientes} cedente(s), ${r.destinatarios} destinatário(s). Abra o PDF, confira e aprove o envio.`,
        }))
      }
    >
      <FileText size={16} aria-hidden /> {aguardando ? 'Gerar nova prévia' : 'Gerar prévia'}
    </button>
  )

  return (
    <div className="flex flex-col gap-3 text-sm" aria-live="polite">
      {aguardando && previa && (
        <div className="flex flex-col gap-3 rounded-[var(--raio-campo)] border p-3" style={{ borderColor: 'var(--ouro-borda)', background: 'var(--ouro-fundo)' }}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="selo selo-alerta">Aguardando aprovação</span>
            <span>
              Prévia de {dataHora(previa.geradaEm)} · {previa.clientes} cedente(s) · {previa.destinatarios} destinatário(s) · gerada por {previa.geradaPorNome ?? '—'}
            </span>
          </div>
          {confirmando ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">
                Enviar o mapa conferido para {previa.destinatarios} destinatário(s)?{!envioLigado && ' (o envio de e-mail está desligado no servidor: ficará como "não enviado")'}
              </span>
              <button
                type="button"
                className="botao botao-primario inline-flex items-center gap-2"
                disabled={ocupado}
                onClick={() =>
                  void executar(
                    () => mapaGarantiasRepository.aprovarPrevia(previa.id),
                    (r) => ({ tipo: 'normal', texto: `Aprovado. ${r.destinatarios} e-mail(s) em envio — acompanhe abaixo; pode continuar usando o sistema.` }),
                  ).then(() => setConfirmando(false))
                }
              >
                <Send size={16} aria-hidden /> Confirmar envio
              </button>
              <button type="button" className="botao botao-secundario" onClick={() => setConfirmando(false)}>
                Cancelar
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <a className="botao botao-secundario inline-flex items-center gap-2" href={mapaGarantiasRepository.urlPdfPrevia(previa.id)} target="_blank" rel="noopener">
                <FileText size={16} aria-hidden /> Abrir PDF da prévia
              </a>
              {podeEditar && (
                <>
                  <button
                    type="button"
                    className="botao botao-secundario inline-flex items-center gap-2"
                    disabled={ocupado}
                    onClick={() => void executar(() => mapaGarantiasRepository.descartarPrevia(previa.id), 'Prévia descartada.')}
                  >
                    <Trash2 size={16} aria-hidden /> Descartar
                  </button>
                  <button type="button" className="botao botao-primario inline-flex items-center gap-2" disabled={ocupado} onClick={() => setConfirmando(true)}>
                    <CheckCircle2 size={16} aria-hidden /> Aprovar e enviar
                  </button>
                </>
              )}
            </div>
          )}
          <p className="text-xs" style={{ color: 'var(--texto-apagado)' }}>
            Sai exatamente o que está na prévia. Se chegar uma foto nova do Bitfin ou algum ajuste mudar depois dela, a aprovação é recusada e é preciso gerar outra.
          </p>
        </div>
      )}

      {fila && previa && (
        <div className="flex flex-col gap-2 rounded-[var(--raio-campo)] border p-3" style={{ borderColor: 'var(--cor-borda)' }}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`selo ${situacaoEnvio.classe}`}>{situacaoEnvio.texto}</span>
            <span>
              {enviando ? `${fila.total - fila.pendentes} de ${fila.total} e-mail(s)` : `${fila.enviados} enviado(s)${fila.falhas ? ` · ${fila.falhas} falha(s)` : ''}${fila.naoEnviados ? ` · ${fila.naoEnviados} não enviado(s)` : ''}`} · aprovado por{' '}
              {previa.decididaPorNome ?? '—'} em {dataHora(previa.decididaEm)}
            </span>
          </div>
          {enviando && (
            <div className="h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,.08)' }} role="progressbar" aria-label="Andamento do envio" aria-valuemin={0} aria-valuemax={fila.total} aria-valuenow={fila.total - fila.pendentes}>
              <span className="block h-full" style={{ width: `${Math.round(((fila.total - fila.pendentes) / Math.max(fila.total, 1)) * 100)}%`, background: 'var(--ouro)' }} />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <a className="botao botao-secundario inline-flex items-center gap-2" href={mapaGarantiasRepository.urlPdfPrevia(previa.id)} target="_blank" rel="noopener">
              <FileText size={16} aria-hidden /> PDF enviado
            </a>
            {podeEditar && !enviando && fila.falhas > 0 && (
              <button
                type="button"
                className="botao botao-secundario inline-flex items-center gap-2"
                disabled={ocupado}
                onClick={() => void executar(() => mapaGarantiasRepository.reenviarFalhas(previa.id), (r) => ({ tipo: 'normal', texto: `${r.reenfileirados} e-mail(s) de volta à fila.` }))}
              >
                <RefreshCw size={16} aria-hidden /> Reenviar falhas
              </button>
            )}
          </div>
        </div>
      )}

      {previa && (previa.status === 'DESCARTADA' || previa.status === 'SUBSTITUIDA') && (
        <p className="text-xs" style={{ color: 'var(--texto-apagado)' }}>
          Última prévia {previa.status === 'DESCARTADA' ? 'descartada' : 'substituída'} em {dataHora(previa.decididaEm)}
          {previa.motivo ? ` — ${previa.motivo}` : ''}
        </p>
      )}

      {podeEditar && !confirmando && <div className="flex flex-wrap items-center gap-3">{gerar}</div>}
      {!aguardando && !fila && (
        <p className="text-xs" style={{ color: 'var(--texto-apagado)' }}>
          O mapa não sai sozinho: gere a prévia, confira o PDF e aprove. Os e-mails são enviados em segundo plano.
        </p>
      )}
    </div>
  )
}
