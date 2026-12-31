'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ExternalLink, LayoutDashboard, Settings2 } from 'lucide-react'
import { MENU_EVENT, leggiMenu } from '@/lib/menu-config-client'
import type { LinkPersonale } from '@/lib/menu-config'

/**
 * Widget "Link e dashboard": i link esterni aggiunti in Impostazioni › menu
 * e le dashboard di Overview progetti, a portata di clic.
 */

export default function LinkRapidiWidget() {
  const [link, setLink] = useState<LinkPersonale[] | null>(null)

  useEffect(() => {
    let attivo = true
    const leggi = (forza: boolean) =>
      leggiMenu(forza).then((s) => {
        if (attivo) setLink(s.config?.link ?? [])
      })
    void leggi(false)
    const aggiorna = () => void leggi(true)
    window.addEventListener(MENU_EVENT, aggiorna)
    return () => {
      attivo = false
      window.removeEventListener(MENU_EVENT, aggiorna)
    }
  }, [])

  return (
    <div className="ui-jm">
      <ul className="ui-lr">
        <li>
          <Link href="/overview_progetti?dashboard=ess" className="ui-lr-item">
            <LayoutDashboard size={16} aria-hidden="true" />
            Dashboard ESS
          </Link>
        </li>
        <li>
          <Link href="/overview_progetti?dashboard=sika" className="ui-lr-item">
            <LayoutDashboard size={16} aria-hidden="true" />
            Dashboard Sika
          </Link>
        </li>
        {(link ?? []).map((l) => (
          <li key={l.id}>
            <a href={l.url} target="_blank" rel="noopener noreferrer" className="ui-lr-item" title={l.url}>
              <ExternalLink size={16} aria-hidden="true" />
              {l.nome}
              <span className="sr-only">(si apre in una nuova scheda)</span>
            </a>
          </li>
        ))}
      </ul>
      {link !== null && link.length === 0 && (
        <p className="m-0 text-[12px] text-[var(--ui-fg-2)]">
          Aggiungi i tuoi link esterni in{' '}
          <Link href="/settings" className="ui-link-arrow !min-h-0">
            <Settings2 size={12} aria-hidden="true" /> Impostazioni › menu
          </Link>
          : compariranno qui.
        </p>
      )}
    </div>
  )
}
