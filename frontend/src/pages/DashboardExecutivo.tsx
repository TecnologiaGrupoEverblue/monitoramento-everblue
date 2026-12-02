import { useQuery, useQueryClient } from '@tanstack/react-query'
import GraficoBarrasDimensao, { type ItemDimensao } from '../components/charts/GraficoBarrasDimensao'
import GraficoEntradasSaidas from '../components/charts/GraficoEntradasSaidas'
import GraficoLinhaSerie from '../components/charts/GraficoLinhaSerie'
import GraficoPizza from '../components/charts/GraficoPizza'
import PainelDiretoria from '../components/PainelDiretoria'
import { GradeEquilibrada } from '../components/ui/GradeEquilibrada'
import { KpiCard, NumeroHero, Painel } from '../components/ui/Card'
import { useDrillDown } from '../contexts/DrillDownContext'
import { useFiltros } from '../contexts/FiltrosContext'
import { criticidadeCor } from '../theme/colors'
import { consultas } from '../consultas'
import { Carregando, ErroCarga } from '../components/ui/EstadoCarga'
import { formatarData, formatarMoeda, formatarPercentual, formatarVariacao } from '../utils/formatters'

type Dimensao = 'status' | 'gerenteId' | 'plataformaId' | 'setor' | 'grupoEconomicoId' | 'produto'

const formatarInteiro = (n: number) => n.toLocaleString('pt-BR')

export default function DashboardExecutivo() {
  const { filtros, carregando: carregandoFiltros } = useFiltros()
  const { abrir } = useDrillDown()

  const clienteConsultas = useQueryClient()
  const ativo = { enabled: !carregandoFiltros }
  const qKpis = useQuery({ ...consultas.kpis(filtros), ...ativo })
  const qSerie = useQuery({ ...consultas.serieSemanal(filtros), ...ativo })
  const qStatus = useQuery({ ...consultas.riscoPorDimensao(filtros, 'status'), ...ativo })
  const qGerente = useQuery({ ...consultas.riscoPorDimensao(filtros, 'gerenteId'), ...ativo })
  const qPlataforma = useQuery({ ...consultas.riscoPorDimensao(filtros, 'plataformaId'), ...ativo })
  const qProduto = useQuery({ ...consultas.riscoPorDimensao(filtros, 'produto'), ...ativo })
  const qSetor = useQuery({ ...consultas.riscoPorDimensao(filtros, 'setor'), ...ativo })
  const qGrupo = useQuery({ ...consultas.riscoPorDimensao(filtros, 'grupoEconomicoId'), ...ativo })
  const qCriticidade = useQuery({ ...consultas.criticidade(filtros), ...ativo })
  const qEntSai = useQuery({ ...consultas.entradasSaidas(filtros), ...ativo })
  const qPainel = useQuery({ ...consultas.painelSemanal(filtros), ...ativo })
  const kpis = qKpis.data ?? null
  const serieRisco = qSerie.data ?? []
  const porStatus: ItemDimensao[] = qStatus.data ?? []
  const porGerente: ItemDimensao[] = qGerente.data ?? []
  const porPlataforma: ItemDimensao[] = qPlataforma.data ?? []
  const porProduto: ItemDimensao[] = qProduto.data ?? []
  const porSetor: ItemDimensao[] = qSetor.data ?? []
  const porGrupo: ItemDimensao[] = qGrupo.data ?? []
  const porCriticidade = qCriticidade.data ?? []
  const entradasSaidas = qEntSai.data ?? []
  const painel = qPainel.data ?? null
  const todas = [qKpis, qSerie, qStatus, qGerente, qPlataforma, qProduto, qSetor, qGrupo, qCriticidade, qEntSai, qPainel]
  const carregando = todas.some((q) => q.isPending)
  const erro = todas.find((q) => q.error)?.error ?? null

  function abrirPorDimensao(dimensao: Dimensao) {
    return (item: ItemDimensao) => abrir(`${rotuloDimensao(dimensao)}: ${item.label}`, item.clienteIds)
  }

  async function abrirSemana(semana: string) {
    const todos = await clienteConsultas.fetchQuery(consultas.riscoPorDimensao({ ...filtros, semanaRef: semana }, 'status'))
    const ids = Array.from(new Set(todos.flatMap((i) => i.clienteIds)))
    abrir(`Posição de ${formatarData(semana)}`, ids)
  }

  if (erro) return <ErroCarga erro={erro} aoTentarDeNovo={() => void Promise.all(todas.map((q) => q.refetch()))} />
  if (carregando || !kpis) {
    return <Carregando texto="Carregando dashboard…" forma="tela" />
  }

  const { atual, anterior } = kpis
  // Sem posição anterior não há comparação: nada de "+ valor inteiro (+0,0%)".
  const comparar = kpis.semanaAnterior !== null
  const ant = (a: number, b: number) => (comparar ? { atual: a, anterior: b } : undefined)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="fonte-editorial text-2xl font-semibold" style={{ color: 'var(--cor-primaria)' }}>
          Dashboard Executivo
        </h1>
        <p className="text-sm" style={{ color: 'var(--cor-texto-secundario)' }}>
          Posição em {formatarData(kpis.semanaRef)} · {comparar ? `comparado a ${formatarData(kpis.semanaAnterior)}` : 'sem posição anterior para comparar'}
          {kpis.semanaMesAnterior && ` e a ${formatarData(kpis.semanaMesAnterior)} (mês anterior)`}
        </p>
      </div>

      <div>
        <NumeroHero
          titulo="Risco total EverBlue"
          valor={atual.risco} formatar={formatarMoeda}
          variacao={comparar ? formatarVariacao(atual.risco, anterior.risco) : undefined}
          contexto={comparar ? "vs. semana anterior" : "sem semana anterior"}
          onClick={() => abrir('Risco total EverBlue', porStatus.flatMap((s) => s.clienteIds))}
        />
      </div>
      <div>
        <GradeEquilibrada larguraMinima={190} espaco={12}>
          <KpiCard titulo="Vencido oficial" valor={atual.vencido} formatar={formatarMoeda} valorAnterior={ant(atual.vencido, anterior.vencido)} destaque="critico" />
          <KpiCard titulo="% Vencido" valor={atual.percVencido} formatar={formatarPercentual} formatoVariacao="percentual" destaque="critico" />
          <KpiCard titulo="Clientes/unidades expostas" valor={atual.qtdClientes} formatar={formatarInteiro} formatoVariacao="numero" />
          <KpiCard
            titulo="Risco em Monitoramento"
            valor={atual.riscoMonitoramento} formatar={formatarMoeda}
            valorAnterior={ant(atual.riscoMonitoramento, anterior.riscoMonitoramento)}
            destaque="atencao"
            onClick={() => abrir('Risco em Monitoramento', porStatus.find((s) => s.chave === 'MONITORAMENTO')?.clienteIds ?? [])}
          />
          <KpiCard
            titulo="Risco em Saída de Risco"
            valor={atual.riscoSaidaDeRisco} formatar={formatarMoeda}
            valorAnterior={ant(atual.riscoSaidaDeRisco, anterior.riscoSaidaDeRisco)}
            onClick={() => abrir('Risco em Saída de Risco', porStatus.find((s) => s.chave === 'SAIDA_DE_RISCO')?.clienteIds ?? [])}
          />
          <KpiCard
            titulo="Risco no Jurídico"
            valor={atual.riscoJuridico} formatar={formatarMoeda}
            valorAnterior={ant(atual.riscoJuridico, anterior.riscoJuridico)}
            destaque="critico"
            onClick={() => abrir('Risco no Jurídico', porStatus.find((s) => s.chave === 'JURIDICO')?.clienteIds ?? [])}
          />
          <KpiCard
            titulo="Clientes críticos"
            valor={atual.qtdCriticos} formatar={formatarInteiro}
            formatoVariacao="numero"
            destaque="critico"
            onClick={() => abrir('Clientes críticos', porCriticidade.find((c) => c.criticidade === 'CRITICA')?.clienteIds ?? [])}
          />
          <KpiCard
            titulo="Clientes em atenção"
            valor={atual.qtdAtencao} formatar={formatarInteiro}
            formatoVariacao="numero"
            destaque="atencao"
            onClick={() => abrir('Clientes em atenção', porCriticidade.find((c) => c.criticidade === 'ATENCAO')?.clienteIds ?? [])}
          />
          <KpiCard titulo="Risco crítico" valor={atual.riscoCritico} formatar={formatarMoeda} valorAnterior={ant(atual.riscoCritico, anterior.riscoCritico)} destaque="critico" />
          <KpiCard titulo="Risco em atenção" valor={atual.riscoAtencao} formatar={formatarMoeda} valorAnterior={ant(atual.riscoAtencao, anterior.riscoAtencao)} destaque="atencao" />
          <KpiCard titulo="Limite global" valor={atual.limiteGlobal} formatar={formatarMoeda} formatoVariacao="numero" />
          <KpiCard titulo="Limite consumido" valor={atual.percLimiteConsumido} formatar={formatarPercentual} formatoVariacao="numero" destaque={atual.percLimiteConsumido >= 90 ? 'critico' : 'normal'} />
          <KpiCard titulo="Tranche consumida" valor={atual.percTrancheConsumida} formatar={formatarPercentual} formatoVariacao="numero" destaque={atual.percTrancheConsumida >= 90 ? 'critico' : 'normal'} />
          {atual.qtdApartados > 0 && (
            <KpiCard
              titulo={`Carteira apartada (${atual.qtdApartados}) — fora dos totais`}
              valor={atual.riscoApartado} formatar={formatarMoeda}
              valorAnterior={ant(atual.riscoApartado, anterior.riscoApartado)}
            />
          )}
          {atual.qtdApartados > 0 && <KpiCard titulo="Vencido da carteira apartada" valor={atual.vencidoApartado} formatar={formatarMoeda} formatoVariacao="numero" />}
        </GradeEquilibrada>
      </div>

      {painel && <PainelDiretoria painel={painel} />}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Painel titulo="Evolução semanal do risco — clique num ponto para ver os clientes">
          <GraficoLinhaSerie dados={serieRisco} chaveValor="risco" cor="var(--cor-primaria)" onClickPonto={abrirSemana} />
        </Painel>
        <Painel titulo="Evolução do vencido">
          <GraficoLinhaSerie dados={serieRisco} chaveValor="vencido" cor="var(--cor-critico)" onClickPonto={abrirSemana} />
        </Painel>

        <Painel titulo="Risco por status">
          <GraficoBarrasDimensao dados={porStatus} onClickBarra={abrirPorDimensao('status')} />
        </Painel>
        <Painel titulo="Clientes por criticidade">
          <GraficoPizza
            dados={porCriticidade.map((c) => ({ chave: c.criticidade, label: c.criticidade === 'NORMAL' ? 'Normal' : c.criticidade === 'ATENCAO' ? 'Atenção' : 'Crítica', valor: c.qtd }))}
            cores={{ NORMAL: criticidadeCor.NORMAL.texto, ATENCAO: criticidadeCor.ATENCAO.texto, CRITICA: criticidadeCor.CRITICA.texto }}
            onClickFatia={(chave) => abrir('Clientes por criticidade', porCriticidade.find((c) => c.criticidade === chave)?.clienteIds ?? [])}
          />
        </Painel>

        <Painel titulo="Risco por gerente">
          <GraficoBarrasDimensao dados={porGerente} onClickBarra={abrirPorDimensao('gerenteId')} />
        </Painel>
        <Painel titulo="Risco por plataforma comercial">
          <GraficoBarrasDimensao dados={porPlataforma} onClickBarra={abrirPorDimensao('plataformaId')} />
        </Painel>

        <Painel titulo="Risco por produto">
          <GraficoBarrasDimensao dados={porProduto} onClickBarra={abrirPorDimensao('produto')} />
        </Painel>
        <Painel titulo="Risco por setor">
          <GraficoBarrasDimensao dados={porSetor} onClickBarra={abrirPorDimensao('setor')} />
        </Painel>

        <Painel titulo="Risco por grupo econômico (top 10)" className="xl:col-span-2">
          <GraficoBarrasDimensao dados={porGrupo} onClickBarra={abrirPorDimensao('grupoEconomicoId')} limite={10} />
        </Painel>

        <Painel titulo="Evolução de entradas e saídas de Monitoramento" className="xl:col-span-2">
          <GraficoEntradasSaidas dados={entradasSaidas} />
        </Painel>
      </div>
    </div>
  )
}

function rotuloDimensao(d: Dimensao): string {
  const labels: Record<Dimensao, string> = {
    status: 'Status',
    gerenteId: 'Gerente',
    plataformaId: 'Plataforma',
    setor: 'Setor',
    grupoEconomicoId: 'Grupo econômico',
    produto: 'Produto',
  }
  return labels[d]
}
