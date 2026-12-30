'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { Search } from 'lucide-react'
import { findNavGroup } from '@/lib/nav-config'
import { gruppiDaConfig } from '@/lib/menu-config'
import { useMenuConfig } from '@/lib/menu-config-client'

const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato']
const MESI = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
]

function etichettaOggi(d = new Date()) {
  return `${GIORNI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]} ${d.getFullYear()}`.toUpperCase()
}

function orario(d: Date) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export type PageHeaderProps = {
  title: string
  /** Segmento finale in Newsreader corsivo (al massimo uno). */
  titleAccent?: string
  subtitle?: string
  /** Sostituisce il gruppo del menu nell'eyebrow. */
  eyebrow?: string
  /**
   * Orario dell'ultimo caricamento dei dati, se la pagina lo conosce.
   * Senza, la riga "Dati sincronizzati" non compare.
   */
  syncedAt?: Date | null
  actions?: ReactNode
  /** Mostra il campo di ricerca globale (predefinito: sì). */
  showSearch?: boolean
}

/** Intestazione comune a tutte le sezioni. */
export default function PageHeader({
  title,
  titleAccent,
  subtitle,
  eyebrow,
  syncedAt,
  actions,
  showSearch = true,
}: PageHeaderProps) {
  const pathname = usePathname()
  const searchRef = useRef<HTMLInputElement>(null)
  const { config } = useMenuConfig()
  // B1: la data si calcola nel browser dopo il caricamento. Calcolata durante
  // il rendering restava quella del build (pagine prerenderizzate su Vercel).
  const [oggi, setOggi] = useState<string | null>(null)
  useEffect(() => {
    const aggiorna = () => setOggi(etichettaOggi())
    aggiorna()
    // Se la pagina resta aperta oltre la mezzanotte, la data si aggiorna.
    const t = window.setInterval(aggiorna, 60_000)
    return () => window.clearInterval(t)
  }, [])

  const gruppo =
    eyebrow ?? findNavGroup(pathname, config ? gruppiDaConfig(config) : undefined)

  // ⌘K / Ctrl+K porta il focus sulla ricerca.
  useEffect(() => {
    if (!showSearch) return

    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      }
    }

    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [showSearch])

  return (
    <header className="ui-page-head">
      <div className="left">
        <p className="ui-eyebrow">
          {gruppo ?? ''}
          {gruppo && oggi ? ' · ' : ''}
          {oggi ?? ''}
        </p>
        <h1 className="ui-title">
          {title}
          {titleAccent && (
            <>
              {' '}
              <em>{titleAccent}</em>
            </>
          )}
        </h1>
        {subtitle && <p className="ui-subtitle">{subtitle}</p>}
        {syncedAt && (
          <div className="ui-status-line">
            <span className="ui-status-dot" aria-hidden="true" />
            <span suppressHydrationWarning>Dati sincronizzati alle {orario(syncedAt)}</span>
          </div>
        )}
      </div>

      {(showSearch || actions) && (
        <div className="right">
          {showSearch && (
            <div className="ui-search" role="search">
              <label htmlFor="global-search" className="sr-only">
                Cerca in MyHRM
              </label>
              <Search className="ui-icon" strokeWidth={1.5} aria-hidden />
              <input
                ref={searchRef}
                id="global-search"
                type="search"
                placeholder="Cerca ticket, clienti…"
                autoComplete="off"
                aria-keyshortcuts="Control+K Meta+K"
              />
              <kbd aria-hidden="true">⌘K</kbd>
            </div>
          )}
          {actions}
        </div>
      )}
    </header>
  )
}
