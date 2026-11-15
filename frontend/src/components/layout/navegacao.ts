import {
  Camera,
  ClipboardList,
  DoorOpen,
  FileSignature,
  FolderOpen,
  History,
  LayoutDashboard,
  Scale,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react'

/**
 * A lista de telas num lugar só (Padrão Visual V26): o menu lateral, a busca
 * Ctrl+K e o caminho do cabeçalho leem daqui.
 *   `curto`: nome embaixo do ícone (o completo vai na dica e no leitor de tela;
 *            o curto está sempre contido no completo).
 *   `gestao`: só Administrador, Diretoria e Gerente (o servidor também recusa).
 */
export type GrupoMenu = 'Dia a dia' | 'Negócios' | 'Administração'

export interface ItemMenu {
  rota: string
  nome: string
  curto: string
  icone: LucideIcon
  grupo: GrupoMenu
  gestao?: boolean
  /** Fixo no rodapé do menu (Configurações). */
  rodape?: boolean
}

export const SISTEMA = 'Monitoramento'

export const ITENS_MENU: ItemMenu[] = [
  { rota: '/', nome: 'Dashboard Executivo', curto: 'Dashboard', icone: LayoutDashboard, grupo: 'Dia a dia' },
  { rota: '/monitoramento', nome: 'Clientes em Monitoramento', curto: 'Clientes', icone: ShieldAlert, grupo: 'Dia a dia' },
  { rota: '/saida-de-risco', nome: 'Saída de Risco', curto: 'Saída de Risco', icone: DoorOpen, grupo: 'Dia a dia' },
  { rota: '/juridico', nome: 'Jurídico', curto: 'Jurídico', icone: Scale, grupo: 'Dia a dia' },
  { rota: '/planos-de-acao', nome: 'Planos de Ação', curto: 'Planos', icone: ClipboardList, grupo: 'Dia a dia' },
  { rota: '/gerentes-plataformas', nome: 'Gerentes e Plataformas', curto: 'Gerentes', icone: Users, grupo: 'Negócios' },
  { rota: '/comites', nome: 'Comitês e Atas', curto: 'Comitês', icone: FileSignature, grupo: 'Negócios' },
  { rota: '/historico', nome: 'Histórico', curto: 'Histórico', icone: History, grupo: 'Negócios' },
  { rota: '/mapa-garantias', nome: 'Mapa de Garantias', curto: 'Garantias', icone: ShieldCheck, grupo: 'Negócios', gestao: true },
  { rota: '/foto-bitfin', nome: 'Foto do Bitfin', curto: 'Foto', icone: Camera, grupo: 'Administração', gestao: true },
  { rota: '/arquivos', nome: 'Central de Arquivos', curto: 'Arquivos', icone: FolderOpen, grupo: 'Administração' },
  { rota: '/cadastros', nome: 'Parâmetros', curto: 'Parâmetros', icone: Settings, grupo: 'Administração', gestao: true, rodape: true },
]

export const GRUPOS: GrupoMenu[] = ['Dia a dia', 'Negócios', 'Administração']

export function itensVisiveis(acessoGestao: boolean): ItemMenu[] {
  return ITENS_MENU.filter((i) => !i.gestao || acessoGestao)
}

/** Seção do menu de uma rota (a ficha do cliente não tem seção própria). */
export function secaoDe(caminho: string): string | null {
  if (caminho === '/') return '/'
  const item = ITENS_MENU.find((i) => i.rota !== '/' && (caminho === i.rota || caminho.startsWith(`${i.rota}/`)))
  if (item) return item.rota
  return caminho === '/importacao' ? '/foto-bitfin' : null
}

/** Caminho "Sistema / Módulo / Tela" do cabeçalho. */
export function caminhoDaTela(caminho: string, secaoAtual: string): { modulo: string; tela: string } {
  if (caminho.startsWith('/clientes/')) {
    const origem = ITENS_MENU.find((i) => i.rota === secaoAtual)
    return { modulo: origem?.nome ?? 'Clientes', tela: 'Ficha do cliente' }
  }
  if (caminho === '/importacao') return { modulo: 'Administração', tela: 'Importação semanal' }
  const item = ITENS_MENU.find((i) => i.rota === secaoDe(caminho))
  return item ? { modulo: item.grupo, tela: item.nome } : { modulo: SISTEMA, tela: 'Página não encontrada' }
}
