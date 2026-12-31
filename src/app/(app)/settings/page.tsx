'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import AppPage from '@/components/ui/AppPage'
import { useTheme, type ThemeMode } from '@/components/ThemeProvider'
import MenuEditor from '@/components/settings/MenuEditor'
import { setNavMode, useNavMode, type NavMode } from '@/lib/nav-mode'
import { toast } from '@/lib/toast'

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: 'Chiaro' },
  { value: 'dark', label: 'Scuro' },
  { value: 'system', label: 'Automatico' },
]

const NAV_OPTIONS: { value: NavMode; label: string }[] = [
  { value: 'side', label: 'Menu laterale' },
  { value: 'dock', label: 'In basso al centro' },
]

export default function SettingsPage() {
  const supabase = useMemo(() => createClient(), [])
  const { mode, setMode } = useTheme()
  const navMode = useNavMode()

  const [loading, setLoading] = useState(true)
  const [userEmail, setUserEmail] = useState('')
  const [userId, setUserId] = useState('')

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

      setLoading(false)
    }

    init()

    return () => {
      attivo = false
    }
  }, [supabase])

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

          <section className="ui-card" aria-labelledby="s-widget" style={{ gridColumn: '1 / -1' }}>
            <div className="ui-card-head">
              <h2 id="s-widget" className="ui-card-title">
                Widget
              </h2>
              <span className="ui-meta">Home e dashboard</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-strong)] pt-4">
              <p className="m-0 flex-1 text-sm text-[var(--ui-fg-2)]">
                Il catalogo dei widget di MyHRM e dei blocchi generati dall&apos;AI: anteprima, Home, dashboard e nuovi
                widget dall&apos;AI.
              </p>
              <Link href="/settings/widget" className="ui-btn ui-btn-sm ui-btn-primary">
                Gestisci widget
              </Link>
            </div>
          </section>

          <section className="ui-card" aria-labelledby="s-menu" style={{ gridColumn: '1 / -1' }}>
            <div className="ui-card-head">
              <h2 id="s-menu" className="ui-card-title">
                Voci del menu
              </h2>
              <span className="ui-meta">La Home si apre dal logo</span>
            </div>
            <div className="border-t border-[var(--border-strong)] pt-4">
              <MenuEditor />
            </div>
          </section>
        </div>
      )}
    </AppPage>
  )
}
