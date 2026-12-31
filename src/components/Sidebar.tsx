'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  ChevronDown,
  ExternalLink,
  LogOut,
  Menu,
  PanelBottom,
  PanelLeft,
  SlidersHorizontal,
  X,
} from 'lucide-react'

import { createClient } from '@/lib/supabase'
import HrmLogo from '@/components/HrmLogo'
import { toast } from '@/lib/toast'
import { gruppiDaConfig } from '@/lib/menu-config'
import { useMenuConfig } from '@/lib/menu-config-client'
import {
  NAV_GROUPS,
  filterVisible,
  findNavGroup,
  isItemActive,
  type NavGroup,
  type NavItem,
} from '@/lib/nav-config'
import {
  applyNavMode,
  hasStoredNavMode,
  navModeFromPosition,
  setNavMode,
  useNavMode,
  type NavMode,
} from '@/lib/nav-mode'

type SidebarSettingsResponse = {
  sidebar_visible_paths?: string[] | null
  sidebar_position?: string | null
}

type Profilo = {
  nome: string | null
  nome_completo: string | null
}

function iniziali(nome: string) {
  const parti = nome.trim().split(/\s+/).filter(Boolean)
  if (parti.length === 0) return '–'
  const prima = parti[0]?.[0] ?? ''
  const ultima = parti.length > 1 ? parti[parti.length - 1]?.[0] ?? '' : ''
  return (prima + ultima).toUpperCase()
}

const ICON_PROPS = { className: 'ui-icon', strokeWidth: 1.5, 'aria-hidden': true } as const

function NavEntry({
  item,
  pathname,
  className,
  onNavigate,
}: {
  item: NavItem
  pathname: string | null
  className: string
  onNavigate?: () => void
}) {
  const { Icon } = item

  if (item.external) {
    return (
      <a
        href={item.path}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        onClick={onNavigate}
      >
        <Icon {...ICON_PROPS} />
        {item.name}
        <ExternalLink className="ext" strokeWidth={1.5} aria-hidden />
        <span className="sr-only">(si apre in una nuova scheda)</span>
      </a>
    )
  }

  const attivo = isItemActive(item, pathname)

  return (
    <Link
      href={item.path}
      className={className}
      aria-current={attivo ? 'page' : undefined}
      onClick={onNavigate}
    >
      <Icon {...ICON_PROPS} />
      {item.name}
    </Link>
  )
}

export default function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const navMode = useNavMode()

  const [visiblePaths, setVisiblePaths] = useState<string[] | null>(null)
  const [nomeUtente, setNomeUtente] = useState<string>('')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [openGroup, setOpenGroup] = useState<string | null>(null)

  const sideRef = useRef<HTMLElement>(null)
  const dockRef = useRef<HTMLElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const pendingFocus = useRef<NavMode | null>(null)

  /* ---------------- preferenze e utente ---------------- */

  const loadSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/settings/sidebar', { cache: 'no-store' })
      const j: SidebarSettingsResponse | null = await res.json().catch(() => null)

      setVisiblePaths(
        Array.isArray(j?.sidebar_visible_paths) && j.sidebar_visible_paths.length > 0
          ? j.sidebar_visible_paths
          : null
      )

      // Su un dispositivo nuovo adottiamo la posizione salvata nel profilo.
      if (!hasStoredNavMode() && j?.sidebar_position) {
        applyNavMode(navModeFromPosition(j.sidebar_position))
      }
    } catch {
      setVisiblePaths(null)
    }
  }, [])

  useEffect(() => {
    loadSettings()
    window.addEventListener('sidebar-updated', loadSettings)
    return () => window.removeEventListener('sidebar-updated', loadSettings)
  }, [loadSettings])

  useEffect(() => {
    let annullato = false

    async function caricaUtente() {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()

      if (annullato || userError || !user) return

      const { data: profilo, error: profiloError } = await supabase
        .from('profili')
        .select('nome, nome_completo')
        .eq('id', user.id)
        .maybeSingle<Profilo>()

      if (annullato) return

      const nome =
        (!profiloError && (profilo?.nome_completo || profilo?.nome)) ||
        user.email ||
        ''
      setNomeUtente(nome)
    }

    caricaUtente()

    return () => {
      annullato = true
    }
  }, [supabase])

  // Menu personalizzato (Impostazioni › Voci del menu) o, se non c'è,
  // quello predefinito con le vecchie preferenze di visibilità.
  const { config: menuConfig } = useMenuConfig()

  const gruppi: NavGroup[] = useMemo(
    () =>
      menuConfig
        ? gruppiDaConfig(menuConfig)
        : NAV_GROUPS.map((g) => ({ ...g, items: filterVisible(g.items, visiblePaths) })).filter(
            (g) => g.items.length > 0
          ),
    [menuConfig, visiblePaths]
  )

  const gruppoCorrente = findNavGroup(pathname, gruppi)

  /* ---------------- chiusure ---------------- */

  // Cambiando pagina si chiudono il pannello mobile e i menu della barra.
  useEffect(() => {
    setMobileOpen(false)
    setOpenGroup(null)
  }, [pathname])

  // Blocca lo scorrimento mentre il pannello mobile è aperto.
  useEffect(() => {
    if (!mobileOpen) return
    const precedente = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const primo = sideRef.current?.querySelector<HTMLElement>('a, button')
    primo?.focus()

    return () => {
      document.body.style.overflow = precedente
    }
  }, [mobileOpen])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return

      if (openGroup) {
        const gruppo = openGroup
        setOpenGroup(null)
        dockRef.current
          ?.querySelector<HTMLButtonElement>(`[data-group="${CSS.escape(gruppo)}"]`)
          ?.focus()
      }

      if (mobileOpen) {
        setMobileOpen(false)
        menuButtonRef.current?.focus()
      }
    }

    const onClick = (e: MouseEvent) => {
      if (!openGroup) return
      const target = e.target as Node
      if (!dockRef.current?.contains(target)) setOpenGroup(null)
    }

    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [openGroup, mobileOpen])

  // Aprendo un menu della barra, il focus va sulla prima voce.
  useEffect(() => {
    if (!openGroup) return
    const indice = gruppi.findIndex((g) => g.name === openGroup)
    const primo = dockRef.current?.querySelector<HTMLElement>(`#dock-menu-${indice} a`)
    primo?.focus()
  }, [openGroup, gruppi])

  /* ---------------- cambio modalità ---------------- */

  const cambiaModalita = (mode: NavMode) => {
    pendingFocus.current = mode
    setNavMode(mode)
    toast(mode === 'dock' ? 'Menu spostato in basso al centro.' : 'Menu riportato a lato.')
  }

  // Dopo il cambio, il focus va sul controllo equivalente della nuova modalità.
  useEffect(() => {
    if (!pendingFocus.current || pendingFocus.current !== navMode) return
    pendingFocus.current = null

    const id = navMode === 'dock' ? 'nav-move-back' : 'nav-move'
    requestAnimationFrame(() => document.getElementById(id)?.focus())
  }, [navMode])

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
    router.replace('/login')
    router.refresh()
  }

  const settingsAttive = pathname?.startsWith('/settings') ?? false

  return (
    <>
      {/* Barra superiore su telefono */}
      <div className="ui-mobilebar">
        <Link href="/home" className="flex items-center gap-2.5 text-inherit no-underline">
          <HrmLogo />
          <span className="sr-only">MyHRM</span>
        </Link>
        <button
          ref={menuButtonRef}
          type="button"
          className="ui-icon-btn"
          aria-label="Apri il menu"
          aria-controls="app-side"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen(true)}
        >
          <Menu {...ICON_PROPS} />
        </button>
      </div>

      <div
        className={`ui-side-scrim ${mobileOpen ? 'is-open' : ''}`}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      {/* Menu laterale (e pannello a scomparsa su telefono) */}
      <aside
        id="app-side"
        ref={sideRef}
        className={`ui-side ${mobileOpen ? 'is-open' : ''}`}
        aria-label="Navigazione"
      >
        <div className="ui-side-brand">
          <Link href="/home" className="text-inherit" aria-label="MyHRM, home">
            <HrmLogo label="" />
          </Link>
          <span className="tag" aria-hidden="true">
            MYHRM
          </span>
          {mobileOpen && (
            <button
              type="button"
              className="ui-icon-btn"
              aria-label="Chiudi il menu"
              onClick={() => {
                setMobileOpen(false)
                menuButtonRef.current?.focus()
              }}
            >
              <X {...ICON_PROPS} />
            </button>
          )}
        </div>

        <nav aria-label="Menu principale" className="ui-nav">
          {gruppi.map((g, gi) => (
            <div className="ui-nav-group" key={`${gi}-${g.name}`}>
              <p className="ui-nav-head" id={`nav-h-${gi}`}>
                {g.name}
              </p>
              <ul className="ui-nav-list" aria-labelledby={`nav-h-${gi}`}>
                {g.items.map((item) => (
                  <li key={item.path}>
                    <NavEntry
                      item={item}
                      pathname={pathname}
                      className="ui-nav-link"
                      onNavigate={() => setMobileOpen(false)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="ui-side-foot">
          <button
            id="nav-move"
            type="button"
            className="ui-nav-link ui-nav-move"
            onClick={() => cambiaModalita('dock')}
          >
            <PanelBottom {...ICON_PROPS} />
            Sposta il menu in basso
          </button>
          <Link
            href="/settings"
            className="ui-nav-link"
            aria-current={settingsAttive ? 'page' : undefined}
          >
            <SlidersHorizontal {...ICON_PROPS} />
            Impostazioni
          </Link>
          <div className="ui-user">
            <span className="ui-avatar" aria-hidden="true">
              {iniziali(nomeUtente)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="name">{nomeUtente || 'Utente'}</span>
              <span className="org">HRM Group</span>
            </span>
            <button
              type="button"
              className="ui-icon-btn"
              aria-label="Esci"
              title="Esci"
              onClick={handleLogout}
            >
              <LogOut {...ICON_PROPS} />
            </button>
          </div>
        </div>
      </aside>

      {/* Barra flottante in basso al centro */}
      <nav className="ui-dock" aria-label="Menu principale" ref={dockRef}>
        <Link href="/home" className="ui-dock-logo" aria-label="MyHRM, home">
          <HrmLogo label="" />
        </Link>
        <span className="ui-dock-sep" aria-hidden="true" />

        <ul className="ui-dock-groups">
          {gruppi.map((g, gi) => {
            const aperto = openGroup === g.name
            const corrente = gruppoCorrente === g.name
            const menuId = `dock-menu-${gi}`
            const GroupIcon = g.external ? ExternalLink : g.Icon

            return (
              <li className="ui-dock-group" key={`${gi}-${g.name}`}>
                <button
                  type="button"
                  className={`ui-dock-btn ${corrente ? 'is-current' : ''}`}
                  aria-expanded={aperto}
                  aria-controls={menuId}
                  data-group={g.name}
                  onClick={() => setOpenGroup(aperto ? null : g.name)}
                >
                  <GroupIcon {...ICON_PROPS} />
                  <span className="lbl">{g.name}</span>
                  <ChevronDown className="chev" strokeWidth={1.5} aria-hidden />
                </button>

                <ul className="ui-dock-menu" id={menuId} hidden={!aperto}>
                  <li className="title" aria-hidden="true">
                    {g.name}
                  </li>
                  {g.items.map((item) => (
                    <li key={item.path}>
                      <NavEntry
                        item={item}
                        pathname={pathname}
                        className=""
                        onNavigate={() => setOpenGroup(null)}
                      />
                    </li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ul>

        <span className="ui-dock-sep" aria-hidden="true" />
        <Link
          href="/settings"
          className={`ui-dock-btn ${settingsAttive ? 'is-current' : ''}`}
          aria-label="Impostazioni"
          aria-current={settingsAttive ? 'page' : undefined}
        >
          <SlidersHorizontal {...ICON_PROPS} />
        </Link>
        <button
          id="nav-move-back"
          type="button"
          className="ui-icon-btn"
          aria-label="Riporta il menu a lato"
          title="Riporta il menu a lato"
          onClick={() => cambiaModalita('side')}
        >
          <PanelLeft {...ICON_PROPS} />
        </button>
      </nav>
    </>
  )
}
