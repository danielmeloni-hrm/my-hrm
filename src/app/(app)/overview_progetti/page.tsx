'use client'

import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, LayoutDashboard, RefreshCw } from 'lucide-react'
import AppPage from '@/components/ui/AppPage'
import {
  DASHBOARD_ETICHETTE,
  DASHBOARD_NOMI,
  DASHBOARD_SANDBOX,
  isDashboardNome,
  type DashboardNome,
} from '@/lib/dashboard-html'

/**
 * Overview progetti: le dashboard HTML di Simona (ESS, Sika).
 * L'HTML arriva da /api/dashboard/<nome>, solo per account HRM, ed è
 * mostrato in un iframe isolato (sandbox): non vede la sessione di MyHRM.
 */

const CHIAVE_SCELTA = 'myhrm-overview-dashboard'

type Info =
  | { stato: 'carico' }
  | { stato: 'ok'; aggiornato_il: string }
  | { stato: 'assente' }
  | { stato: 'errore'; messaggio: string }

export default function OverviewProgettiPage() {
  const [nome, setNome] = useState<DashboardNome>('ess')
  const [info, setInfo] = useState<Info>({ stato: 'carico' })
  const [versione, setVersione] = useState(0)

  // Scelta ricordata: ?dashboard=sika ha la precedenza sul localStorage.
  useEffect(() => {
    try {
      const daUrl = new URLSearchParams(window.location.search).get('dashboard')
      const salvata = window.localStorage.getItem(CHIAVE_SCELTA)
      const scelta = isDashboardNome(daUrl) ? daUrl : isDashboardNome(salvata) ? salvata : null
      if (scelta) setNome(scelta)
    } catch {
      // localStorage non disponibile: resta ESS.
    }
  }, [])

  const scegli = (n: DashboardNome) => {
    setNome(n)
    try {
      window.localStorage.setItem(CHIAVE_SCELTA, n)
    } catch {
      // ignora
    }
  }

  const caricaInfo = useCallback(async (n: DashboardNome) => {
    setInfo({ stato: 'carico' })
    try {
      const res = await fetch(`/api/dashboard/${n}?info=1`, { cache: 'no-store' })
      if (res.status === 401) return setInfo({ stato: 'errore', messaggio: 'Sessione scaduta: rientra in MyHRM.' })
      if (res.status === 403)
        return setInfo({ stato: 'errore', messaggio: 'Le dashboard sono visibili solo agli account HRM con email confermata.' })
      const json = (await res.json().catch(() => null)) as
        | { ok: boolean; caricata?: boolean; aggiornato_il?: string | null; message?: string }
        | null
      if (!res.ok || !json?.ok) {
        return setInfo({ stato: 'errore', messaggio: json?.message ?? `Errore ${res.status}` })
      }
      setInfo(json.caricata && json.aggiornato_il ? { stato: 'ok', aggiornato_il: json.aggiornato_il } : { stato: 'assente' })
    } catch (err) {
      console.error('Errore lettura dashboard:', err)
      setInfo({ stato: 'errore', messaggio: 'Impossibile raggiungere il server.' })
    }
  }, [])

  useEffect(() => {
    void caricaInfo(nome)
  }, [nome, caricaInfo, versione])

  const etichetta = DASHBOARD_ETICHETTE[nome]
  const src = info.stato === 'ok' ? `/api/dashboard/${nome}?v=${encodeURIComponent(info.aggiornato_il)}` : null

  return (
    <AppPage
      title="Overview progetti"
      subtitle={
        info.stato === 'ok'
          ? `Dashboard ${etichetta} · aggiornata il ${new Date(info.aggiornato_il).toLocaleString('it-IT', {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}`
          : `Dashboard ${etichetta}`
      }
      icon={<LayoutDashboard size={22} />}
      maxWidth="full"
      actions={
        <div className="flex items-center gap-2">
          <div className="ui-seg" role="group" aria-label="Dashboard da mostrare">
            {DASHBOARD_NOMI.map((n) => (
              <button key={n} type="button" aria-pressed={nome === n} onClick={() => scegli(n)}>
                {DASHBOARD_ETICHETTE[n]}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="ui-btn ui-btn-sm ui-btn-ghost"
            onClick={() => setVersione((v) => v + 1)}
            title="Ricarica la dashboard"
          >
            <RefreshCw size={14} aria-hidden="true" />
            Ricarica
          </button>
          {src && (
            <a href={src} target="_blank" rel="noreferrer" className="ui-btn ui-btn-sm ui-btn-ghost" title="Apri in una nuova scheda">
              <ExternalLink size={14} aria-hidden="true" />
              Apri
            </a>
          )}
        </div>
      }
    >
      {info.stato === 'carico' && <div className="ui-empty" role="status">Caricamento della dashboard {etichetta}…</div>}

      {info.stato === 'assente' && (
        <div className="ui-empty">
          La dashboard {etichetta} non è ancora stata caricata. Comparirà qui dopo il primo invio dal PC di Simona.
        </div>
      )}

      {info.stato === 'errore' && (
        <div className="ui-banner" role="alert">
          {info.messaggio}
        </div>
      )}

      {src && (
        <iframe
          key={`${nome}-${versione}`}
          src={src}
          title={`Dashboard ${etichetta}`}
          sandbox={DASHBOARD_SANDBOX}
          referrerPolicy="no-referrer"
          className="ui-dash-frame"
        />
      )}
    </AppPage>
  )
}
