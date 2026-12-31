import type { LucideIcon } from 'lucide-react'
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Building2,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  FolderOpen,
  GitBranch,
  Home,
  KeyRound,
  KanbanSquare,
  LayoutDashboard,
  LayoutGrid,
  LayoutList,
  ListChecks,
  Mail,
  Megaphone,
  PlusCircle,
  StickyNote,
  Ticket,
  Users,
  Workflow,
  Columns3,
} from 'lucide-react'

/**
 * Menu dell'app, unico per sidebar, barra in basso e Impostazioni.
 * Le voci sono quelle già esistenti, raggruppate come nel prototipo
 * (docs/design/myhrm-prototipo.html). I titoli delle pagine usano lo
 * stesso nome della voce.
 */

export type NavItem = {
  name: string
  path: string
  Icon: LucideIcon
  /** Link esterno: si apre in una nuova scheda. */
  external?: boolean
}

export type NavGroup = {
  name: string
  Icon: LucideIcon
  items: NavItem[]
  external?: boolean
}

export const NAV_GROUPS: NavGroup[] = [
  {
    name: 'Lavoro',
    Icon: Home,
    items: [
      { name: 'Nuova attività', path: '/new_ticket', Icon: PlusCircle },
      { name: 'Attività in lavorazione', path: '/dashboard_in_lavorazione', Icon: ListChecks },
      { name: 'Note', path: '/note_board', Icon: StickyNote },
      { name: 'Overview progetti', path: '/overview_progetti', Icon: LayoutDashboard },
      { name: 'Dashboard', path: '/dashboard_widget', Icon: LayoutGrid },
    ],
  },
  {
    name: 'Board',
    Icon: KanbanSquare,
    items: [
      { name: 'Sprint', path: '/dashboard', Icon: KanbanSquare },
      { name: 'Opex', path: '/dashboard_opex', Icon: Columns3 },
    ],
  },
  {
    name: 'Ticket',
    Icon: Ticket,
    items: [
      { name: 'Attività', path: '/tutti-i-ticket', Icon: Ticket },
      { name: 'Incident', path: '/tutti-gli-incident', Icon: AlertTriangle },
      { name: 'Change', path: '/changes', Icon: GitBranch },
      { name: 'Thread email', path: '/topic_email', Icon: Mail },
      { name: 'Segnalazioni', path: '/segnalazioni', Icon: Megaphone },
    ],
  },
  {
    name: 'Pianificazione',
    Icon: CalendarDays,
    items: [
      { name: 'Calendario rilasci', path: '/calendario', Icon: CalendarDays },
      { name: 'Calendario rilasci CHG', path: '/calendario_chg', Icon: CalendarRange },
      { name: 'Permessi e ferie', path: '/ferie', Icon: CalendarCheck },
      { name: 'Flussi operativi', path: '/flussi_operativi', Icon: Workflow },
    ],
  },
  {
    name: 'Archivio',
    Icon: FolderOpen,
    items: [
      { name: 'Documenti e progetti', path: '/progetti', Icon: FolderOpen },
      { name: 'Knowledge', path: '/knowledge', Icon: BookOpen },
      { name: 'Report', path: '/report_progetti', Icon: BarChart3 },
      { name: 'Clienti', path: '/clienti', Icon: Building2 },
      { name: 'Risorse', path: '/risorse', Icon: Users },
      // Resta nel menu finché il Password Vault non passa in Impostazioni (punto B1).
      { name: 'Password Vault', path: '/password', Icon: KeyRound },
    ],
  },
  {
    name: 'ServiceNow',
    Icon: LayoutList,
    external: true,
    items: [
      {
        name: 'Sprint su ServiceNow',
        path: 'https://esselunga.service-now.com/rm_story_list.do?sysparm_view=unified_agile_board&sysparm_query=^ORDERBYglobal_rank^sprint=acddf36f2beef2d0bad7f0b16e91bfd1^assignment_group=4ea500b11bee0914efde5421604bcb5d',
        Icon: KanbanSquare,
        external: true,
      },
      {
        name: 'Opex su ServiceNow',
        path: 'https://esselunga.service-now.com/rm_story_list.do?sysparm_view=unified_agile_board&sysparm_query=^ORDERBYglobal_rank^sprint=c424047b2be236d0bad7f0b16e91bffe^assignment_group=6b47e7723385fa18cf0f7e282e5c7b6d',
        Icon: Columns3,
        external: true,
      },
    ],
  },
]

export const ALL_NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items)

/**
 * Voci aggiunte dopo che l'utente aveva salvato le preferenze: restano
 * visibili finché non risalva le impostazioni del menu.
 */
export const NEW_DEFAULT_VISIBLE_PATHS = [
  '/flussi_operativi',
  '/home',
  '/risorse',
  '/segnalazioni',
  '/ferie',
  '/knowledge',
  '/overview_progetti',
  '/dashboard_widget',
]

/** Pagine fuori dal menu, con il gruppo da mostrare nell'eyebrow. */
const EXTRA_GROUPS: { prefix: string; group: string; name: string }[] = [
  // Home non è nel menu: si apre dal logo.
  { prefix: '/home', group: 'Lavoro', name: 'Home' },
  { prefix: '/settings/widget', group: 'Impostazioni', name: 'Widget' },
  { prefix: '/settings', group: 'Account', name: 'Impostazioni' },
  { prefix: '/ticket/', group: 'Ticket', name: 'Dettaglio attività' },
  { prefix: '/changes/', group: 'Ticket', name: 'Dettaglio change' },
  { prefix: '/i-miei-ticket', group: 'Lavoro', name: 'I miei ticket' },
  { prefix: '/ai', group: 'Lavoro', name: 'Assistente' },
]

export function isItemActive(item: NavItem, pathname: string | null) {
  if (!pathname || item.external) return false
  return pathname === item.path || pathname.startsWith(item.path + '/')
}

/**
 * Gruppo della pagina corrente, per eyebrow e barra in basso.
 * `groups`: le categorie del menu personalizzato, se l'utente lo ha salvato.
 */
export function findNavGroup(
  pathname: string | null,
  groups: NavGroup[] = NAV_GROUPS
): string | null {
  if (!pathname) return null

  for (const g of groups) {
    if (g.items.some((i) => isItemActive(i, pathname))) return g.name
  }

  const extra = EXTRA_GROUPS.find((e) => pathname.startsWith(e.prefix))
  return extra?.group ?? null
}

/** Filtra le voci in base alle preferenze di visibilità salvate. */
export function filterVisible(items: NavItem[], visiblePaths: string[] | null) {
  if (!visiblePaths) return items
  return items.filter(
    (i) =>
      visiblePaths.includes(i.path) ||
      NEW_DEFAULT_VISIBLE_PATHS.includes(i.path)
  )
}
