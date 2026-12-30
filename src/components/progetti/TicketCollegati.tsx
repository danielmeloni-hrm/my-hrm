'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ClipboardList, Link2, Unlink, Zap } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import Drawer from '@/components/ui/Drawer'
import { toast } from '@/lib/toast'

/**
 * Ticket collegati a un documento operativo
 * (tabella documenti_operativi_ticket, vedi supabase/documenti_operativi_ticket.sql).
 */

export type TipoTicket = 'attivita' | 'incident'

export type TicketCollegato = {
  linkId: string
  tipo: TipoTicket
  id: string
  n_tag: string | null
  titolo: string | null
  stato: string | null
}

type RisultatoRicerca = Omit<TicketCollegato, 'linkId'>

export const SELECT_COLLEGAMENTI =
  'id, documento_id, ticket_id, incident_id, ticket:ticket_id ( id, n_tag, titolo, stato ), incident:incident_id ( id, n_tag, titolo, stato )'

type RigaCollegamento = {
  id: string
  documento_id: string
  ticket_id: string | null
  incident_id: string | null
  ticket: { id: string; n_tag: string | null; titolo: string | null; stato: string | null } | null
  incident: { id: string; n_tag: string | null; titolo: string | null; stato: string | null } | null
}

/** Righe della tabella dei collegamenti → mappa documento → ticket collegati. */
export function raggruppaCollegamenti(righe: RigaCollegamento[]) {
  const mappa = new Map<string, TicketCollegato[]>()
  for (const r of righe) {
    const t = r.ticket ?? r.incident
    if (!t) continue
    const voce: TicketCollegato = {
      linkId: r.id,
      tipo: r.ticket ? 'attivita' : 'incident',
      id: String(t.id),
      n_tag: t.n_tag,
      titolo: t.titolo,
      stato: t.stato,
    }
    const k = String(r.documento_id)
    mappa.set(k, [...(mappa.get(k) ?? []), voce])
  }
  for (const lista of mappa.values()) {
    lista.sort((a, b) => (a.n_tag ?? '').localeCompare(b.n_tag ?? ''))
  }
  return mappa
}

/** Etichette compatte dei ticket collegati, per la cella della tabella. */
export function ChipTicket({ ticket }: { ticket: TicketCollegato }) {
  return (
    <Link
      href={`/ticket/${ticket.id}`}
      className="ui-chip ui-chip-sm ui-ticket-chip"
      data-tone={ticket.tipo === 'incident' ? 'danger' : 'link'}
      title={`${ticket.tipo === 'incident' ? 'Incident' : 'Attività'}: ${ticket.titolo ?? ''}${
        ticket.stato ? ` · ${ticket.stato}` : ''
      }`}
    >
      {ticket.tipo === 'incident' ? <Zap size={11} aria-hidden="true" /> : null}
      {ticket.n_tag || 'Senza TAG'}
    </Link>
  )
}

export default function TicketCollegatiDrawer({
  supabase,
  documento,
  collegati,
  onClose,
  onCambio,
}: {
  supabase: SupabaseClient
  documento: { id: string; titolo: string; sottotitolo?: string } | null
  collegati: TicketCollegato[]
  onClose: () => void
  /** Dopo un collegamento o uno scollegamento: ricarica i dati. */
  onCambio: () => void
}) {
  const [ricerca, setRicerca] = useState('')
  const [risultati, setRisultati] = useState<RisultatoRicerca[]>([])
  const [cerco, setCerco] = useState(false)
  const [inCorso, setInCorso] = useState<string | null>(null)

  useEffect(() => {
    setRicerca('')
    setRisultati([])
  }, [documento?.id])

  // Ricerca con un piccolo ritardo, su TAG e titolo, in attività e incident.
  useEffect(() => {
    const q = ricerca.trim()
    if (!documento || q.length < 2) {
      setRisultati([])
      return
    }
    let attivo = true
    const timer = setTimeout(async () => {
      setCerco(true)
      const filtro = `n_tag.ilike.%${q.replace(/[%,()]/g, ' ')}%,titolo.ilike.%${q.replace(/[%,()]/g, ' ')}%`
      const [t, i] = await Promise.all([
        supabase.from('ticket').select('id, n_tag, titolo, stato').or(filtro).order('n_tag', { ascending: false }).limit(15),
        supabase.from('incident').select('id, n_tag, titolo, stato').or(filtro).order('n_tag', { ascending: false }).limit(10),
      ])
      if (!attivo) return
      if (t.error) console.error('Errore ricerca ticket:', t.error.message)
      if (i.error) console.warn('Ricerca incident non disponibile:', i.error.message)
      setRisultati([
        ...((t.data ?? []) as Omit<RisultatoRicerca, 'tipo'>[]).map((r) => ({ ...r, id: String(r.id), tipo: 'attivita' as const })),
        ...((i.data ?? []) as Omit<RisultatoRicerca, 'tipo'>[]).map((r) => ({ ...r, id: String(r.id), tipo: 'incident' as const })),
      ])
      setCerco(false)
    }, 250)
    return () => {
      attivo = false
      clearTimeout(timer)
    }
  }, [ricerca, documento, supabase])

  const giaCollegati = useMemo(() => new Set(collegati.map((c) => `${c.tipo}:${c.id}`)), [collegati])

  const collega = async (r: RisultatoRicerca) => {
    if (!documento) return
    setInCorso(`${r.tipo}:${r.id}`)
    const { error } = await supabase.from('documenti_operativi_ticket').insert({
      documento_id: documento.id,
      ticket_id: r.tipo === 'attivita' ? r.id : null,
      incident_id: r.tipo === 'incident' ? r.id : null,
    })
    setInCorso(null)
    if (error) {
      console.error('Errore collegamento ticket:', error.message, error)
      toast(error.code === '23505' ? 'Il ticket è già collegato.' : `Collegamento non riuscito: ${error.message}`, 'error')
      return
    }
    toast(`${r.n_tag || 'Ticket'} collegato.`)
    onCambio()
  }

  const scollega = async (c: TicketCollegato) => {
    setInCorso(c.linkId)
    const { error } = await supabase.from('documenti_operativi_ticket').delete().eq('id', c.linkId)
    setInCorso(null)
    if (error) {
      console.error('Errore scollegamento ticket:', error.message, error)
      toast(`Operazione non riuscita: ${error.message}`, 'error')
      return
    }
    toast(`${c.n_tag || 'Ticket'} scollegato.`)
    onCambio()
  }

  return (
    <Drawer
      open={Boolean(documento)}
      onClose={onClose}
      eyebrow={documento?.sottotitolo ? `Documento operativo · ${documento.sottotitolo}` : 'Documento operativo'}
      title={documento?.titolo ?? ''}
      width={560}
    >
      <section className="flex flex-col gap-2" aria-labelledby="tc-collegati">
        <h3 id="tc-collegati" className="ui-label m-0">
          Ticket collegati ({collegati.length})
        </h3>
        {collegati.length === 0 ? (
          <p className="ui-empty !p-4">Nessun ticket collegato a questo documento.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {collegati.map((c) => (
              <li key={c.linkId} className="ui-tc-riga">
                <TipoIcona tipo={c.tipo} />
                <Link href={`/ticket/${c.id}`} className="min-w-0 flex-1">
                  <span className="ui-cell-tag-link block !ml-0">{c.n_tag || 'Senza TAG'}</span>
                  <span className="block truncate text-sm text-[var(--ui-fg)]">{c.titolo || 'Senza titolo'}</span>
                </Link>
                {c.stato && <span className="ui-chip ui-chip-sm shrink-0">{c.stato}</span>}
                <button
                  type="button"
                  className="ui-kc-icon"
                  onClick={() => scollega(c)}
                  disabled={inCorso === c.linkId}
                  title="Scollega"
                  aria-label={`Scollega ${c.n_tag ?? 'il ticket'}`}
                >
                  <Unlink size={15} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="tc-aggiungi">
        <h3 id="tc-aggiungi" className="ui-label m-0">
          Collega un ticket
        </h3>
        <label className="ui-pill-field w-full">
          <span>Cerca</span>
          <input
            type="search"
            placeholder="Cerca per TAG o titolo (attività e incident)"
            aria-label="Cerca un ticket da collegare"
            value={ricerca}
            onChange={(e) => setRicerca(e.target.value)}
            autoFocus
          />
        </label>

        {ricerca.trim().length >= 2 && (
          <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-live="polite">
            {cerco && risultati.length === 0 && <li className="ui-meta text-[12px] text-[var(--ui-fg-2)]">Ricerca…</li>}
            {!cerco && risultati.length === 0 && <li className="ui-empty !p-4">Nessun ticket trovato.</li>}
            {risultati.map((r) => {
              const chiave = `${r.tipo}:${r.id}`
              const collegato = giaCollegati.has(chiave)
              return (
                <li key={chiave} className="ui-tc-riga">
                  <TipoIcona tipo={r.tipo} />
                  <span className="min-w-0 flex-1">
                    <span className="ui-meta block text-[12px] text-[var(--ui-fg-2)]">{r.n_tag || 'Senza TAG'}</span>
                    <span className="block truncate text-sm">{r.titolo || 'Senza titolo'}</span>
                  </span>
                  <button
                    type="button"
                    className={`ui-btn ui-btn-sm ${collegato ? 'ui-btn-ghost' : 'ui-btn-ink'}`}
                    onClick={() => collega(r)}
                    disabled={collegato || inCorso === chiave}
                  >
                    <Link2 size={14} aria-hidden="true" />
                    {collegato ? 'Collegato' : 'Collega'}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </Drawer>
  )
}

function TipoIcona({ tipo }: { tipo: TipoTicket }) {
  return tipo === 'incident' ? (
    <span className="ui-kc-icon shrink-0 text-[var(--st-danger)]" title="Incident" aria-label="Incident">
      <Zap size={15} aria-hidden="true" />
    </span>
  ) : (
    <span className="ui-kc-icon shrink-0" title="Attività" aria-label="Attività">
      <ClipboardList size={15} aria-hidden="true" />
    </span>
  )
}
