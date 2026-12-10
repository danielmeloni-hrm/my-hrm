'use client'

import { useEffect, useState } from 'react'
import { NAV_STORAGE_KEY } from '@/lib/nav-mode-script'

/**
 * Posizione del menu: laterale (predefinita) o barra in basso al centro.
 *
 * La scelta vive in tre posti:
 * - l'attributo data-nav su <html>, impostato prima del rendering dallo
 *   script NAV_INIT_SCRIPT (nav-mode-script.ts), così non si vede il menu sbagliato;
 * - localStorage, per il dispositivo;
 * - le preferenze utente (user_sidebar_settings.sidebar_position), già
 *   gestite da /api/settings/sidebar: "bottom" = barra in basso.
 */

export type NavMode = 'side' | 'dock'

const NAV_EVENT = 'myhrm:nav-mode'

export function isNavMode(value: unknown): value is NavMode {
  return value === 'side' || value === 'dock'
}

export function navModeFromPosition(position: unknown): NavMode {
  return position === 'bottom' ? 'dock' : 'side'
}

export function readNavMode(): NavMode {
  if (typeof document === 'undefined') return 'side'
  return document.documentElement.dataset.nav === 'dock' ? 'dock' : 'side'
}

export function hasStoredNavMode(): boolean {
  try {
    return isNavMode(localStorage.getItem(NAV_STORAGE_KEY))
  } catch {
    return false
  }
}

/** Applica la modalità senza salvarla sul server (es. preferenza caricata). */
export function applyNavMode(mode: NavMode) {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.nav = mode

  try {
    localStorage.setItem(NAV_STORAGE_KEY, mode)
  } catch {
    // localStorage non disponibile: la scelta vale per la sessione.
  }

  window.dispatchEvent(new CustomEvent<NavMode>(NAV_EVENT, { detail: mode }))
}

/**
 * Salva la posizione anche nelle preferenze utente. L'API riscrive tutte le
 * impostazioni del menu, quindi rileggiamo quelle attuali e cambiamo solo
 * la posizione: voci visibili, ordine, icone e colore restano intatti.
 */
async function persistNavMode(mode: NavMode) {
  try {
    const res = await fetch('/api/settings/sidebar', { cache: 'no-store' })
    if (!res.ok) return
    const current = await res.json().catch(() => null)
    if (!current) return

    await fetch('/api/settings/sidebar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sidebar_visible_paths: current.sidebar_visible_paths ?? [],
        sidebar_position: mode === 'dock' ? 'bottom' : 'left',
        sidebar_items_config: current.sidebar_items_config ?? {},
        sidebar_color: current.sidebar_color ?? null,
        sidebar_order: current.sidebar_order ?? [],
      }),
    })
  } catch {
    // La scelta resta valida su questo dispositivo anche se il salvataggio fallisce.
  }
}

export function setNavMode(mode: NavMode) {
  applyNavMode(mode)
  void persistNavMode(mode)
}

export function useNavMode(): NavMode {
  const [mode, setMode] = useState<NavMode>('side')

  useEffect(() => {
    setMode(readNavMode())

    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<NavMode>).detail
      setMode(isNavMode(detail) ? detail : readNavMode())
    }

    window.addEventListener(NAV_EVENT, onChange)
    return () => window.removeEventListener(NAV_EVENT, onChange)
  }, [])

  return mode
}
