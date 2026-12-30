'use client'

import { useEffect, useState } from 'react'
import { normalizzaConfig, type MenuConfig } from '@/lib/menu-config'

/**
 * Menu personalizzato dell'utente, letto una volta da /api/settings/menu e
 * condiviso fra sidebar, intestazione delle pagine e Impostazioni.
 * Dopo un salvataggio: window.dispatchEvent(new Event(MENU_EVENT)).
 */

export const MENU_EVENT = 'menu-updated'

export type StatoMenu = {
  config: MenuConfig | null
  caricato: boolean
  /** La tabella user_menu_config non esiste ancora nel database. */
  tabellaMancante: boolean
}

let cache: Promise<StatoMenu> | null = null

async function carica(): Promise<StatoMenu> {
  try {
    const res = await fetch('/api/settings/menu', { cache: 'no-store' })
    const json = await res.json().catch(() => null)
    return {
      config: json?.ok ? normalizzaConfig(json.config) : null,
      caricato: true,
      tabellaMancante: !!json?.tabellaMancante,
    }
  } catch {
    return { config: null, caricato: true, tabellaMancante: false }
  }
}

export function leggiMenu(forza = false) {
  if (!cache || forza) cache = carica()
  return cache
}

export function useMenuConfig(): StatoMenu {
  const [stato, setStato] = useState<StatoMenu>({
    config: null,
    caricato: false,
    tabellaMancante: false,
  })

  useEffect(() => {
    let attivo = true
    leggiMenu().then((s) => attivo && setStato(s))

    const onUpdate = () => {
      leggiMenu(true).then((s) => attivo && setStato(s))
    }
    window.addEventListener(MENU_EVENT, onUpdate)

    return () => {
      attivo = false
      window.removeEventListener(MENU_EVENT, onUpdate)
    }
  }, [])

  return stato
}
