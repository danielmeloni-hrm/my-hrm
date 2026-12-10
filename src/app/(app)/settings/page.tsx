'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import AppPage from '@/components/ui/AppPage'
import { useTheme, type ThemeMode } from '@/components/ThemeProvider'
import { NAV_GROUPS } from '@/lib/nav-config'
import { setNavMode, useNavMode, type NavMode } from '@/lib/nav-mode'
import { toast } from '@/lib/toast'

type SidebarSettingsResponse = {
  sidebar_visible_paths?: string[] | null
  sidebar_position?: string | null
  sidebar_items_config?: Record<string, unknown> | null
  sidebar_color?: string | null
  sidebar_order?: string[] | null
  message?: string
  warning?: string
}

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: 'Chiaro' },
  { value: 'dark', label: 'Scuro' },
  { value: 'system', label: 'Automatico' },
]

const NAV_OPTIONS: { value: NavMode; label: string }[] = [
  { value: 'side', label: 'Menu laterale' },
  { value: 'dock', label: 'In basso al centro' },
]

/** Voci interne del menu che l'utente può nascondere. */
const VOCI_MENU = NAV_GROUPS.map((g) => ({
  gruppo: g.name,
  voci: g.items.filter((i) => i.path !== '/home'),
})).filter((g) => g.voci.length > 0)

const TUTTI_I_PATH = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.path))

export default function SettingsPage() {
  const supabase = useMemo(() => createClient(), [])
  const { mode, setMode } = useTheme()
  const navMode = useNavMode()

  const [loading, setLoading] = useState(true)
  const [userEmail, setUserEmail] = useState('')
  const [userId, setUserId] = useState('')

  // Preferenze del menu: le voci visibili si modificano qui; icone, colore e
  // ordine salvati in passato non si usano più ma vengono conservati.
  const [selectedPaths, setSelectedPaths] = useState<string[]>([])
  const [salvate, setSalvate] = useState<SidebarSettingsResponse>({})
  const [savingMenu, setSavingMenu] = useState(false)
  const [menuError, setMenuError] = useState('')

  const [newPassword, setNewPassword] = useState('')
  const [pwdLoading, setPwdLoading] = useState(false)
  const [pwdError, setPwdError] = useState('')

  useEffect(() => {
    let attivo = true

    async function init() {
      setLoading(true)

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()
      if (!attivo) return

      if (!userError && user) {
        setUserEmail(user.email ?? '')
        setUserId(user.id)
      }

      try {
        const res = await fetch('/api/settings/sidebar', { cache: 'no-store' })
        const json: SidebarSettingsResponse | null = await res.json().catch(() => null)
        if (!attivo) return

        setSalvate(json ?? {})
        setSelectedPaths(
          Array.isArray(json?.sidebar_visible_paths) && json.sidebar_visible_paths.length > 0
            ? json.sidebar_visible_paths
            : TUTTI_I_PATH
        )
      } catch {
        setSelectedPaths(TUTTI_I_PATH)
      }

      setLoading(false)
    }

    init()

    return () => {
      attivo = false
    }
  }, [supabase])

  const togglePath = (path: string) => {
    setMenuError('')
    setSelectedPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    )
  }

  const saveMenu = async () => {
    setSavingMenu(true)
    setMenuError('')

    try {
      const res = await fetch('/api/settings/sidebar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sidebar_visible_paths: Array.from(new Set(['/home', ...selectedPaths])),
          sidebar_position: navMode === 'dock' ? 'bottom' : 'left',
          sidebar_items_config: salvate.sidebar_items_config ?? {},
          sidebar_color: salvate.sidebar_color ?? null,
          sidebar_order: salvate.sidebar_order ?? [],
        }),
      })

      const esito: SidebarSettingsResponse | null = await res.json().catch(() => null)

      if (!res.ok) {
        setMenuError(esito?.message || 'Non è stato possibile salvare le voci del menu.')
        return
      }

      window.dispatchEvent(new Event('sidebar-updated'))
      toast(esito?.warning || 'Voci del menu salvate.')
    } catch {
      setMenuError('Non è stato possibile salvare le voci del menu. Controlla la connessione e riprova.')
    } finally {
      setSavingMenu(false)
    }
  }

  const changePassword = async () => {
    if (newPassword.length < 8) {
      setPwdError('Manca una password di almeno 8 caratteri.')
      return
    }

    setPwdLoading(true)
    setPwdError('')

    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword }),
      })

      const j = await res.json().catch(() => null)

      if (!res.ok) {
        setPwdError(j?.message || 'Non è stato possibile aggiornare la password.')
        return
      }

      setNewPassword('')
      toast('Password aggiornata.')
    } catch {
      setPwdError('Non è stato possibile aggiornare la password. Controlla la connessione e riprova.')
    } finally {
      setPwdLoading(false)
    }
  }

  return (
    <AppPage title="Impostazioni" eyebrow="Account" showSearch={false}>
      {loading ? (
        <p className="ui-meta" role="status">
          Caricamento delle impostazioni…
        </p>
      ) : (
        <div className="grid gap-6" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))' }}>
          <section className="ui-card" aria-labelledby="s-aspetto">
            <h2 id="s-aspetto" className="ui-card-title mb-3">
              Aspetto
            </h2>

            <div className="flex flex-col gap-2.5 border-t border-[var(--border-strong)] py-4">
              <span className="font-medium" id="lbl-tema">
                Tema
              </span>
              <p className="m-0 text-sm text-[var(--ui-fg-2)]">
                “Automatico” segue l’impostazione del sistema operativo.
              </p>
              <div className="ui-seg" role="group" aria-labelledby="lbl-tema">
                {THEME_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={mode === o.value}
                    onClick={() => setMode(o.value)}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2.5 border-t border-[var(--ui-divider)] py-4">
              <span className="font-medium" id="lbl-nav">
                Posizione del menu
              </span>
              <p className="m-0 text-sm text-[var(--ui-fg-2)]">
                Il menu può stare a lato oppure in basso al centro, come una barra flottante.
                Puoi spostarlo anche dal menu stesso.
              </p>
              <div className="ui-seg" role="group" aria-labelledby="lbl-nav">
                {NAV_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={navMode === o.value}
                    onClick={() => {
                      if (navMode === o.value) return
                      setNavMode(o.value)
                      toast(
                        o.value === 'dock'
                          ? 'Menu spostato in basso al centro.'
                          : 'Menu riportato a lato.'
                      )
                    }}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="ui-card" aria-labelledby="s-account">
            <h2 id="s-account" className="ui-card-title mb-3">
              Account
            </h2>
            <dl className="ui-dl border-t border-[var(--border-strong)] pt-4">
              <dt>Email</dt>
              <dd className="break-all">{userEmail || '–'}</dd>
              <dt>ID utente</dt>
              <dd className="break-all font-mono text-xs">{userId || '–'}</dd>
            </dl>

            <form
              className="mt-6 flex flex-col gap-4 border-t border-[var(--ui-divider)] pt-4"
              onSubmit={(e) => {
                e.preventDefault()
                changePassword()
              }}
              noValidate
            >
              <div className="ui-field">
                <label htmlFor="new-password">
                  Nuova password <span className="req" aria-hidden="true">*</span>
                </label>
                <input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  aria-required="true"
                  aria-describedby="new-password-hint"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value)
                    setPwdError('')
                  }}
                />
                <span className="hint" id="new-password-hint">
                  Almeno 8 caratteri
                </span>
              </div>
              <p className="ui-error" role="alert">
                {pwdError}
              </p>
              <div>
                <button type="submit" className="ui-btn ui-btn-ink" disabled={pwdLoading}>
                  {pwdLoading ? 'Aggiornamento…' : 'Aggiorna password'}
                </button>
              </div>
            </form>
          </section>

          <section className="ui-card" aria-labelledby="s-menu" style={{ gridColumn: '1 / -1' }}>
            <div className="ui-card-head">
              <h2 id="s-menu" className="ui-card-title">
                Voci del menu
              </h2>
              <span className="ui-meta">La Home si apre dal logo</span>
            </div>

            <div className="grid gap-6 border-t border-[var(--border-strong)] pt-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
              {VOCI_MENU.map((g) => (
                <fieldset key={g.gruppo} className="m-0 flex flex-col gap-1 border-0 p-0">
                  <legend className="ui-label mb-2">{g.gruppo}</legend>
                  {g.voci.map((v) => (
                    <label
                      key={v.path}
                      className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[15px]"
                    >
                      <input
                        type="checkbox"
                        className="h-[18px] w-[18px] accent-[var(--ui-link)]"
                        checked={selectedPaths.includes(v.path)}
                        onChange={() => togglePath(v.path)}
                      />
                      {v.name}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
              <p className="ui-error mr-auto" role="alert">
                {menuError}
              </p>
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                onClick={saveMenu}
                disabled={savingMenu}
              >
                {savingMenu ? 'Salvataggio…' : 'Salva voci del menu'}
                <span className="arr" aria-hidden="true">→</span>
              </button>
            </div>
          </section>
        </div>
      )}
    </AppPage>
  )
}
