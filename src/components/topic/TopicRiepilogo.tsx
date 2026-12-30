'use client'

import { useEffect, useState } from 'react'
import {
  CalendarClock,
  CheckCircle2,
  CircleDot,
  Copy,
  Gavel,
  Hourglass,
  RefreshCw,
  Sparkles,
  TriangleAlert,
  X,
} from 'lucide-react'
import { toast } from '@/lib/toast'
import {
  riepilogoInTesto,
  type RiepilogoTopic,
  type RispostaRiepilogo,
} from '@/lib/topic-riepilogo'

/**
 * Riepilogo AI delle email filtrate in /topic_email (topic + cliente):
 * recap, cose da fare, cose chiuse, decisioni, chi aspetta cosa, rischi, date.
 */

type Stato =
  | { tipo: 'vuoto' }
  | { tipo: 'carico' }
  | { tipo: 'errore'; messaggio: string }
  | { tipo: 'ok'; dati: RispostaRiepilogo & { riepilogo: RiepilogoTopic } }

export default function TopicRiepilogo({
  rowIds,
  topic,
  cliente,
  threadCount,
  emailCount,
}: {
  /** Id delle righe di mail_threads dei thread visibili con i filtri. */
  rowIds: string[]
  topic: string
  cliente: string | null
  threadCount: number
  emailCount: number
}) {
  const [stato, setStato] = useState<Stato>({ tipo: 'vuoto' })
  const [filtriUsati, setFiltriUsati] = useState<string | null>(null)

  const firmaFiltri = `${topic}|${cliente ?? ''}|${rowIds.length}`
  const filtriCambiati = stato.tipo === 'ok' && filtriUsati !== firmaFiltri

  // Filtri svuotati: il riepilogo precedente non vale più.
  useEffect(() => {
    if (!topic && !cliente) setStato({ tipo: 'vuoto' })
  }, [topic, cliente])

  const titolo = ['Riepilogo', topic && `"${topic}"`, cliente && `· ${cliente}`].filter(Boolean).join(' ')
  const pronto = Boolean(topic || cliente) && rowIds.length > 0

  const genera = async () => {
    setStato({ tipo: 'carico' })
    setFiltriUsati(firmaFiltri)
    try {
      const res = await fetch('/api/ai/topic-email-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rowIds, topic, cliente }),
      })
      const json = (await res.json().catch(() => null)) as RispostaRiepilogo | null
      if (!res.ok || !json?.ok) {
        setStato({ tipo: 'errore', messaggio: json?.message || `Errore ${res.status}` })
        return
      }
      if (!json.riepilogo) {
        setStato({ tipo: 'errore', messaggio: json.message || 'Nessun riepilogo disponibile.' })
        return
      }
      setStato({ tipo: 'ok', dati: { ...json, riepilogo: json.riepilogo } })
    } catch (err) {
      console.error('Riepilogo topic:', err)
      setStato({ tipo: 'errore', messaggio: 'Impossibile raggiungere il server.' })
    }
  }

  const copia = async (r: RiepilogoTopic) => {
    try {
      await navigator.clipboard.writeText(riepilogoInTesto(r, titolo))
      toast('Riepilogo copiato.')
    } catch {
      toast('Copia non riuscita.', 'error')
    }
  }

  return (
    <section className="ui-card ui-tr" aria-labelledby="tr-titolo">
      <header className="ui-tr-h">
        <span className="ui-tr-icon" aria-hidden="true">
          <Sparkles size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="tr-titolo" className="ui-tr-title">
            {stato.tipo === 'ok' ? titolo : 'Riepilogo del tema'}
          </h2>
          <p className="ui-meta m-0 text-[12px] text-[var(--ui-fg-2)]">
            {stato.tipo === 'ok'
              ? `${stato.dati.thread} thread · ${stato.dati.emailUsate} email lette${
                  stato.dati.threadEsclusi ? ` · ${stato.dati.threadEsclusi} thread più vecchi esclusi` : ''
                }${stato.dati.accorciate ? ' · email lunghe accorciate' : ''}`
              : pronto
                ? `${threadCount} thread e ${emailCount} email con i filtri attuali`
                : 'Cerca un topic e/o scegli un cliente, poi genera il riepilogo di tutte le email sul tema.'}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {stato.tipo === 'ok' && (
            <>
              <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={() => copia(stato.dati.riepilogo)}>
                <Copy size={14} aria-hidden="true" />
                Copia
              </button>
              <button
                type="button"
                className="ui-kc-icon"
                onClick={() => setStato({ tipo: 'vuoto' })}
                title="Chiudi il riepilogo"
                aria-label="Chiudi il riepilogo"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </>
          )}
          {stato.tipo !== 'ok' || filtriCambiati ? (
            <button
              type="button"
              className="ui-btn ui-btn-sm ui-btn-primary"
              onClick={genera}
              disabled={!pronto || stato.tipo === 'carico'}
              title={pronto ? undefined : 'Serve almeno un topic o un cliente'}
            >
              {stato.tipo === 'carico' ? (
                <RefreshCw size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles size={14} aria-hidden="true" />
              )}
              {stato.tipo === 'carico' ? 'Leggo le email…' : filtriCambiati ? 'Aggiorna con i nuovi filtri' : 'Genera riepilogo'}
            </button>
          ) : null}
        </div>
      </header>

      {stato.tipo === 'errore' && (
        <p className="ui-banner m-0" role="alert">
          {stato.messaggio}
        </p>
      )}

      {stato.tipo === 'ok' && <Corpo r={stato.dati.riepilogo} />}
    </section>
  )
}

function Corpo({ r }: { r: RiepilogoTopic }) {
  const thread = (t: string | null) => (t ? <span className="ui-tr-thread">{t}</span> : null)

  return (
    <div className="ui-tr-body">
      <p className="ui-tr-recap">{r.recap}</p>

      <div className="ui-tr-grid">
        <Sezione titolo="Cose da fare" tono="work" icona={<CircleDot size={14} />} n={r.da_fare.length}>
          {r.da_fare.map((x, i) => (
            <li key={i}>
              <span>{x.cosa}</span>
              <span className="ui-tr-meta">
                {x.chi && <b>{x.chi}</b>}
                {x.entro && <span>entro {x.entro}</span>}
                {thread(x.thread)}
              </span>
            </li>
          ))}
        </Sezione>

        <Sezione titolo="Chi aspetta cosa" tono="warn" icona={<Hourglass size={14} />} n={r.attese.length}>
          {r.attese.map((x, i) => (
            <li key={i}>
              <span>
                <b>{x.chi_aspetta || '?'}</b> aspetta da <b>{x.da_chi || '?'}</b>: {x.cosa}
              </span>
              <span className="ui-tr-meta">
                {x.da_quando && <span>dal {x.da_quando}</span>}
                {thread(x.thread)}
              </span>
            </li>
          ))}
        </Sezione>

        <Sezione titolo="Decisioni" tono="link" icona={<Gavel size={14} />} n={r.decisioni.length}>
          {r.decisioni.map((x, i) => (
            <li key={i}>
              <span>{x.decisione}</span>
              <span className="ui-tr-meta">
                {x.chi && <b>{x.chi}</b>}
                {x.quando && <span>{x.quando}</span>}
                {thread(x.thread)}
              </span>
            </li>
          ))}
        </Sezione>

        <Sezione titolo="Cose chiuse" tono="ok" icona={<CheckCircle2 size={14} />} n={r.chiuse.length}>
          {r.chiuse.map((x, i) => (
            <li key={i}>
              <span>{x.cosa}</span>
              <span className="ui-tr-meta">
                {x.quando && <span>{x.quando}</span>}
                {thread(x.thread)}
              </span>
            </li>
          ))}
        </Sezione>

        {r.rischi.length > 0 && (
          <Sezione titolo="Rischi e punti aperti" tono="danger" icona={<TriangleAlert size={14} />} n={r.rischi.length}>
            {r.rischi.map((x, i) => (
              <li key={i}>
                <span>{x}</span>
              </li>
            ))}
          </Sezione>
        )}

        {r.date.length > 0 && (
          <Sezione titolo="Date importanti" tono="idle" icona={<CalendarClock size={14} />} n={r.date.length}>
            {r.date.map((x, i) => (
              <li key={i}>
                <span>
                  <b className="ui-meta">{x.data}</b> {x.evento}
                </span>
              </li>
            ))}
          </Sezione>
        )}
      </div>

      <p className="ui-meta m-0 text-[11px] text-[var(--ui-fg-2)]">
        Generato dall&apos;AI leggendo le email: verifica i punti importanti sui thread qui sotto.
      </p>
    </div>
  )
}

function Sezione({
  titolo,
  tono,
  icona,
  n,
  children,
}: {
  titolo: string
  tono: 'ok' | 'warn' | 'danger' | 'work' | 'idle' | 'link'
  icona: React.ReactNode
  n: number
  children: React.ReactNode
}) {
  return (
    <section className="ui-tr-sez" data-tone={tono}>
      <h3 className="ui-tr-sez-h">
        <span aria-hidden="true">{icona}</span>
        {titolo}
        <span className="ui-tr-n">{n}</span>
      </h3>
      {n === 0 ? <p className="ui-tr-none">Niente dalle email.</p> : <ul>{children}</ul>}
    </section>
  )
}
