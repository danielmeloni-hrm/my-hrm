'use client'

import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'

/**
 * Widget "Stato del sistema": tempi di risposta di login e database,
 * misurati dal server di MyHRM. Si ricontrolla ogni 5 minuti mentre la
 * pagina è visibile, oppure a mano.
 */

type Misura = { ok: boolean; ms: number | null; lento: boolean; errore: string | null }
type Esito = { auth: Misura; database: Misura; controllato_il: string }

const OGNI_MS = 5 * 60_000

function tono(m: Misura) {
  return !m.ok ? 'danger' : m.lento ? 'warn' : 'ok'
}

export default function StatoSistemaWidget() {
  const [esito, setEsito] = useState<Esito | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [carico, setCarico] = useState(false)

  const controlla = useCallback(async () => {
    setCarico(true)
    const inizio = Date.now()
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 15_000)
      const res = await fetch('/api/widget/stato', { cache: 'no-store', signal: ctrl.signal })
      clearTimeout(timer)
      const json = await res.json().catch(() => null)
      if (!res.ok || !json?.ok) {
        setErrore(json?.message ?? `Il sito ha risposto ${res.status}`)
        setEsito(null)
      } else {
        setEsito(json as Esito)
        setErrore(null)
      }
    } catch {
      setErrore(`Il sito non ha risposto (dopo ${Math.round((Date.now() - inizio) / 1000)} s)`)
      setEsito(null)
    } finally {
      setCarico(false)
    }
  }, [])

  useEffect(() => {
    void controlla()
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void controlla()
    }, OGNI_MS)
    return () => clearInterval(t)
  }, [controlla])

  const voci: [string, Misura | null][] = [
    ['Login (Auth)', esito?.auth ?? null],
    ['Database', esito?.database ?? null],
  ]

  return (
    <div className="ui-jm">
      <div className="ui-jm-top">
        <span className="ui-jm-sum">
          <span
            className="ui-dot"
            data-tone={errore ? 'danger' : !esito ? 'idle' : [esito.auth, esito.database].some((m) => !m.ok) ? 'danger' : [esito.auth, esito.database].some((m) => m.lento) ? 'warn' : 'ok'}
            aria-hidden="true"
          />
          {errore
            ? 'Problema di collegamento'
            : !esito
              ? 'Controllo in corso…'
              : [esito.auth, esito.database].some((m) => !m.ok)
                ? 'Servizio non disponibile'
                : [esito.auth, esito.database].some((m) => m.lento)
                  ? 'Risposte lente'
                  : 'Tutto funziona'}
        </span>
        {esito && (
          <span className="ui-meta ml-auto text-[11px] text-[var(--ui-fg-2)]">
            {new Date(esito.controllato_il).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}
          </span>
        )}
        <button type="button" className="ui-kc-icon" onClick={() => void controlla()} disabled={carico} aria-label="Ricontrolla ora" title="Ricontrolla ora">
          <RefreshCw size={14} className={carico ? 'animate-spin' : undefined} aria-hidden="true" />
        </button>
      </div>

      {errore && <p className="ui-banner m-0">{errore}</p>}

      <ul className="ui-jm-list">
        {voci.map(([nome, m]) => (
          <li key={nome} className="ui-jm-row" data-tone={m ? tono(m) : 'idle'}>
            <div className="ui-jm-main">
              <span className="ui-dot" data-tone={m ? tono(m) : 'idle'} aria-hidden="true" />
              <p className="ui-jm-name min-w-0 flex-1">{nome}</p>
              <span className="ui-meta text-[13px]">
                {!m ? '—' : m.ok ? `${m.ms} ms${m.lento ? ' · lento' : ''}` : 'non risponde'}
              </span>
            </div>
            {m?.errore && <p className="ui-jm-sub pl-6">{m.errore}</p>}
          </li>
        ))}
      </ul>
      <p className="m-0 text-[11px] text-[var(--ui-fg-2)]">
        Oltre 1,5 s è lento; senza risposta entro 5 s il servizio è considerato non disponibile. Il dettaglio è nel
        pannello di Supabase.
      </p>
    </div>
  )
}
