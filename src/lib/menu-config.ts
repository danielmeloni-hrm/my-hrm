import type { LucideIcon } from 'lucide-react'
import {
  AlertTriangle,
  BarChart3,
  Bookmark,
  Briefcase,
  Building2,
  CalendarDays,
  Columns3,
  ExternalLink,
  FolderOpen,
  Globe,
  Home,
  Inbox,
  KanbanSquare,
  Layers,
  LayoutList,
  Mail,
  Rocket,
  Settings2,
  Star,
  StickyNote,
  Ticket,
  Users,
  Workflow,
  Wrench,
} from 'lucide-react'
import {
  ALL_NAV_ITEMS,
  NAV_GROUPS,
  filterVisible,
  type NavGroup,
  type NavItem,
} from '@/lib/nav-config'

/**
 * Menu personalizzato dall'utente: categorie con nome e icona, pagine in
 * ordine dentro ogni categoria e pagine nascoste, più i link esterni
 * aggiunti dall'utente (come "Sprint su ServiceNow"). Un link sta nelle
 * voci come "link:<id>" e si apre in una nuova scheda. È salvato nella tabella
 * user_menu_config (vedi supabase/menu_personalizzato.sql).
 *
 * Questo modulo non dipende dal browser: lo usano sia l'API sia la UI.
 */

export type MenuGroupConfig = {
  id: string
  nome: string
  icona: string
  voci: string[]
}

export type LinkPersonale = {
  id: string
  nome: string
  url: string
}

export type MenuConfig = {
  gruppi: MenuGroupConfig[]
  nascoste: string[]
  /** Link esterni dell'utente; facoltativo nelle configurazioni salvate prima. */
  link?: LinkPersonale[]
}

export const MAX_CATEGORIE = 12
export const MAX_NOME_CATEGORIA = 40
export const ID_NASCOSTE = 'nascoste'
export const MAX_LINK = 30
export const MAX_NOME_LINK = 60
export const MAX_URL_LINK = 2000
export const PREFISSO_LINK = 'link:'

export const idVoceLink = (id: string) => `${PREFISSO_LINK}${id}`
export const isVoceLink = (voce: string) => voce.startsWith(PREFISSO_LINK)

/** URL valido per un link del menu: solo http/https, niente spazi. Null se non va bene. */
export function pulisciUrl(raw: unknown): string | null {
  const testo = String(raw ?? '').trim()
  if (!testo || testo.length > MAX_URL_LINK || /\s/.test(testo)) return null
  try {
    const u = new URL(testo)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null
  } catch {
    return null
  }
}

/** Icone disponibili per le categorie (nome Lucide → componente). */
export const MENU_ICONS: Record<string, { Icon: LucideIcon; etichetta: string }> = {
  Briefcase: { Icon: Briefcase, etichetta: 'Valigetta' },
  Home: { Icon: Home, etichetta: 'Casa' },
  KanbanSquare: { Icon: KanbanSquare, etichetta: 'Board' },
  Columns3: { Icon: Columns3, etichetta: 'Colonne' },
  Ticket: { Icon: Ticket, etichetta: 'Ticket' },
  AlertTriangle: { Icon: AlertTriangle, etichetta: 'Attenzione' },
  Inbox: { Icon: Inbox, etichetta: 'Posta in arrivo' },
  Mail: { Icon: Mail, etichetta: 'Email' },
  CalendarDays: { Icon: CalendarDays, etichetta: 'Calendario' },
  Workflow: { Icon: Workflow, etichetta: 'Flusso' },
  Rocket: { Icon: Rocket, etichetta: 'Rilascio' },
  FolderOpen: { Icon: FolderOpen, etichetta: 'Cartella' },
  BarChart3: { Icon: BarChart3, etichetta: 'Grafico' },
  Building2: { Icon: Building2, etichetta: 'Edificio' },
  Users: { Icon: Users, etichetta: 'Persone' },
  StickyNote: { Icon: StickyNote, etichetta: 'Nota' },
  Bookmark: { Icon: Bookmark, etichetta: 'Segnalibro' },
  Star: { Icon: Star, etichetta: 'Stella' },
  Layers: { Icon: Layers, etichetta: 'Livelli' },
  Wrench: { Icon: Wrench, etichetta: 'Strumenti' },
  Settings2: { Icon: Settings2, etichetta: 'Impostazioni' },
  Globe: { Icon: Globe, etichetta: 'Mondo' },
  ExternalLink: { Icon: ExternalLink, etichetta: 'Sito esterno' },
  LayoutList: { Icon: LayoutList, etichetta: 'Elenco' },
}

export const ICONA_PREDEFINITA = 'LayoutList'

const ICONA_GRUPPO_PREDEFINITO: Record<string, string> = {
  Lavoro: 'Briefcase',
  Board: 'KanbanSquare',
  Ticket: 'Ticket',
  Pianificazione: 'CalendarDays',
  Archivio: 'FolderOpen',
  ServiceNow: 'ExternalLink',
}

const PATH_NOTI = new Set(ALL_NAV_ITEMS.map((i) => i.path))
const VOCE_PER_PATH = new Map(ALL_NAV_ITEMS.map((i) => [i.path, i]))

function slug(testo: string) {
  return testo
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function iconaCategoria(nome: string | null | undefined): LucideIcon {
  return MENU_ICONS[nome ?? '']?.Icon ?? MENU_ICONS[ICONA_PREDEFINITA].Icon
}

export function vocePerPath(path: string, link: LinkPersonale[] = []): NavItem | undefined {
  if (isVoceLink(path)) {
    const id = path.slice(PREFISSO_LINK.length)
    const l = link.find((x) => x.id === id)
    return l ? { name: l.nome, path: l.url, Icon: ExternalLink, external: true } : undefined
  }
  return VOCE_PER_PATH.get(path)
}

/** Menu predefinito, rispettando le vecchie preferenze di visibilità. */
export function configPredefinita(visiblePaths: string[] | null = null): MenuConfig {
  const visibili = new Set<string>()
  const gruppi = NAV_GROUPS.map((g) => {
    const voci = filterVisible(g.items, visiblePaths).map((i) => i.path)
    voci.forEach((p) => visibili.add(p))
    return {
      id: slug(g.name) || `g-${Math.random().toString(36).slice(2, 8)}`,
      nome: g.name,
      icona: ICONA_GRUPPO_PREDEFINITO[g.name] ?? ICONA_PREDEFINITA,
      voci,
    }
  })

  return {
    gruppi,
    nascoste: ALL_NAV_ITEMS.map((i) => i.path).filter((p) => !visibili.has(p)),
  }
}

/**
 * Valida una configurazione arrivata dal client o dal database: tiene solo
 * pagine esistenti, una volta sola, nomi e icone validi. Restituisce null
 * se non è una configurazione.
 */
export function normalizzaConfig(raw: unknown): MenuConfig | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as { gruppi?: unknown; nascoste?: unknown }
  if (!Array.isArray(r.gruppi)) return null

  // Link personali: nome e URL validi, id unici.
  const r2 = raw as { link?: unknown }
  const link: LinkPersonale[] = []
  const idLink = new Set<string>()
  for (const l of (Array.isArray(r2.link) ? r2.link : []).slice(0, MAX_LINK)) {
    if (!l || typeof l !== 'object') continue
    const ll = l as Record<string, unknown>
    const nome = String(ll.nome ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_NOME_LINK)
    const url = pulisciUrl(ll.url)
    if (!nome || !url) continue
    let id = String(ll.id ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '')
      .slice(0, 40)
    if (!id || idLink.has(id)) id = `l-${link.length}-${slug(nome).slice(0, 20)}`
    idLink.add(id)
    link.push({ id, nome, url })
  }
  const vociLinkValide = new Set(link.map((l) => idVoceLink(l.id)))

  const usati = new Set<string>()
  const idUsati = new Set<string>()
  const pulisciVoci = (voci: unknown) =>
    (Array.isArray(voci) ? voci : [])
      .filter((p): p is string => typeof p === 'string' && (PATH_NOTI.has(p) || vociLinkValide.has(p)))
      .filter((p) => (usati.has(p) ? false : (usati.add(p), true)))

  const gruppi: MenuGroupConfig[] = []
  for (const g of r.gruppi.slice(0, MAX_CATEGORIE)) {
    if (!g || typeof g !== 'object') continue
    const gg = g as Record<string, unknown>
    const nome = String(gg.nome ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_NOME_CATEGORIA)
    if (!nome) continue

    let id = String(gg.id ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '')
      .slice(0, 40)
    if (!id || id === ID_NASCOSTE || idUsati.has(id)) id = `g-${gruppi.length}-${slug(nome).slice(0, 20)}`
    idUsati.add(id)

    const icona = typeof gg.icona === 'string' && MENU_ICONS[gg.icona] ? gg.icona : ICONA_PREDEFINITA
    gruppi.push({ id, nome, icona, voci: pulisciVoci(gg.voci) })
  }

  const nascoste = pulisciVoci(r.nascoste)
  // Un link che non sta in nessuna categoria finisce fra le nascoste, così non si perde.
  for (const v of vociLinkValide) if (!usati.has(v)) nascoste.push(v)

  return { gruppi, nascoste, link }
}

/**
 * Categorie da mostrare nel menu. Le pagine nuove, che l'utente non ha
 * ancora sistemato, finiscono nella categoria predefinita con lo stesso
 * nome o, se non c'è, nell'ultima. Le categorie vuote non si mostrano.
 */
export function gruppiDaConfig(config: MenuConfig): NavGroup[] {
  const sistemate = new Set<string>([...config.nascoste, ...config.gruppi.flatMap((g) => g.voci)])

  const gruppi: NavGroup[] = config.gruppi.map((g) => {
    const items = g.voci.map((p) => vocePerPath(p, config.link ?? [])).filter((i): i is NavItem => !!i)
    return { name: g.nome, Icon: iconaCategoria(g.icona), items }
  })

  for (const item of ALL_NAV_ITEMS) {
    if (sistemate.has(item.path) || gruppi.length === 0) continue
    const nomeDefault = NAV_GROUPS.find((g) => g.items.some((i) => i.path === item.path))?.name
    const target = gruppi.find((g) => g.name === nomeDefault) ?? gruppi[gruppi.length - 1]
    target.items.push(item)
  }

  // L'icona la sceglie l'utente: niente flag "external" sulla categoria.
  return gruppi.filter((g) => g.items.length > 0)
}
