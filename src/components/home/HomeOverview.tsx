'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import StatusPill, { EnvPill, PriorityTag } from '@/components/ui/StatusPill'
import {
  getPingInfo,
  getProssimeScadenze,
  isTicketAperto,
  type TicketLike,
} from '@/lib/home-widgets'
import { PRIORITA_NUMBER_MAP } from '@/components/parametri_ticket/attivita'
import { rilasciDaTicket } from '@/lib/rilasci'

/**
 * Riepilogo della home nello stile HRM Group. Usa solo i dati che la home
 * carica già (ticket e profili): nessuna query nuova.
 */

type Props = {
  tickets: TicketLike[]
  userId: string | null
}

type Ambito = 'miei' | 'tutti'

const GIORNI3 = ['DOM', 'LUN', 'MAR', 'MER', 'GIO', 'VEN', 'SAB']
const MAX_PRIORITA = 10

const isAttivo = (t: TicketLike) => isTicketAperto(t) && t.stato !== 'Cancellato'
const nomeCliente = (t: TicketLike): string => t.clienti?.nome ?? ''
const isMio = (t: TicketLike, userId: string | null) =>
  !!userId && String(t.assignee ?? '') === userId
const isIncident = (t: TicketLike) => String(t.tipologia ?? '').toLowerCase() === 'incident'

function dataBreve(d: Date | null) {
  if (!d) return null
  return d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit' })
}

function pingLabel(t: TicketLike) {
  const info = getPingInfo(t)
  return info.ultimoPing ? `ultimo ping ${dataBreve(info.ultimoPing)}` : 'mai pingato'
}

function pesoPriorita(t: TicketLike) {
  return PRIORITA_NUMBER_MAP[String(t.priorita ?? '')] ?? 0
}

/** Lunedì e domenica della settimana corrente. */
function settimanaCorrente(now = new Date()) {
  const inizio = new Date(now)
  inizio.setHours(0, 0, 0, 0)
  inizio.setDate(inizio.getDate() - ((inizio.getDay() + 6) % 7))
  const fine = new Date(inizio)
  fine.setDate(inizio.getDate() + 7)
  return { inizio, fine }
}

function Arrow() {
  return (
    <span className="ui-arrow" aria-hidden="true">
      →
    </span>
  )
}

/* ---------------- To do di oggi (salvata su questo dispositivo) ---------------- */

type Todo = { testo: string; fatto: boolean }

function TodoCard({ userId }: { userId: string | null }) {
  const chiave = `myhrm-todo:${userId ?? 'anonimo'}`
  const [voci, setVoci] = useState<Todo[]>([])
  const [nuova, setNuova] = useState('')

  useEffect(() => {
    try {
      const salvate = JSON.parse(localStorage.getItem(chiave) ?? '[]')
      setVoci(Array.isArray(salvate) ? salvate : [])
    } catch {
      setVoci([])
    }
  }, [chiave])

  const salva = (prossime: Todo[]) => {
    setVoci(prossime)
    try {
      localStorage.setItem(chiave, JSON.stringify(prossime))
    } catch {
      // localStorage non disponibile: la lista vale per la sessione.
    }
  }

  const fatte = voci.filter((v) => v.fatto).length

  return (
    <section className="ui-card" aria-labelledby="h-todo">
      <div className="ui-card-head">
        <h2 id="h-todo" className="ui-card-title">
          To do di oggi
        </h2>
        <span className="ui-meta">
          {fatte} / {voci.length} fatte
        </span>
      </div>

      <div className="ui-todo">
        {voci.length === 0 && (
          <p className="ui-meta m-0">Nessuna voce. Aggiungine una qui sotto.</p>
        )}
        {voci.map((v, i) => (
          <div key={`${i}-${v.testo}`} className="flex items-start gap-2">
            <label className={`flex-1 ${v.fatto ? 'is-done' : ''}`}>
              <input
                type="checkbox"
                checked={v.fatto}
                onChange={(e) =>
                  salva(voci.map((x, j) => (j === i ? { ...x, fatto: e.target.checked } : x)))
                }
              />
              <span>{v.testo}</span>
            </label>
            {v.fatto && (
              <button
                type="button"
                className="ui-link-arrow !min-h-0 py-1 text-[11px]"
                onClick={() => salva(voci.filter((_, j) => j !== i))}
              >
                Togli<span className="sr-only"> “{v.testo}”</span>
              </button>
            )}
          </div>
        ))}

        <form
          className="ui-todo-add"
          onSubmit={(e) => {
            e.preventDefault()
            const testo = nuova.trim()
            if (!testo) return
            salva([...voci, { testo, fatto: false }])
            setNuova('')
          }}
        >
          <label htmlFor="todo-new" className="sr-only">
            Aggiungi una voce
          </label>
          <input
            id="todo-new"
            type="text"
            placeholder="Aggiungi una voce"
            maxLength={140}
            value={nuova}
            onChange={(e) => setNuova(e.target.value)}
          />
          <button type="submit" className="ui-add-btn" aria-label="Aggiungi voce">
            <Plus className="ui-icon" strokeWidth={1.5} aria-hidden />
          </button>
        </form>
      </div>
    </section>
  )
}

/* ---------------- Riepilogo ---------------- */

export default function HomeOverview({ tickets, userId }: Props) {
  const [ambito, setAmbito] = useState<Ambito>('miei')
  const [cliente, setCliente] = useState('')

  const attivi = useMemo(() => tickets.filter(isAttivo), [tickets])

  const clienti = useMemo(
    () =>
      Array.from(new Set(attivi.map(nomeCliente).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, 'it')
      ),
    [attivi]
  )

  const kpi = useMemo(() => {
    // Rilasci in produzione dai campi del ticket e dalle note con tag
    // RILASCIO nella storia (A2): ultimi 30 giorni e settimana corrente.
    const { inizio, fine } = settimanaCorrente()
    const oggi = new Date()
    oggi.setHours(0, 0, 0, 0)
    const da30 = new Date(oggi)
    da30.setDate(oggi.getDate() - 30)
    const prod = rilasciDaTicket(tickets as never[]).filter((r) => r.ambiente === 'PROD')
    const giorno = (iso: string) => {
      const [a, m, g] = iso.split('-').map(Number)
      return new Date(a, m - 1, g)
    }
    const ultimi30 = prod.filter((r) => giorno(r.data) >= da30 && giorno(r.data) <= oggi)
    const settimana = prod.filter((r) => giorno(r.data) >= inizio && giorno(r.data) < fine)

    return {
      attivi: attivi.length,
      mieAttivita: attivi.filter((t) => isMio(t, userId) && !isIncident(t)).length,
      mieiIncident: attivi.filter((t) => isMio(t, userId) && isIncident(t)).length,
      rilasciProd: ultimi30.length,
      rilasciSettimana: settimana.length,
    }
  }, [tickets, attivi, userId])

  const filtrati = useMemo(
    () =>
      attivi
        .filter((t) => ambito === 'tutti' || isMio(t, userId))
        .filter((t) => !cliente || nomeCliente(t) === cliente),
    [attivi, ambito, cliente, userId]
  )

  const priorita = useMemo(
    () =>
      [...filtrati]
        .sort(
          (a, b) =>
            pesoPriorita(b) - pesoPriorita(a) ||
            (a.numero_priorita ?? 99) - (b.numero_priorita ?? 99) ||
            (getPingInfo(a).ultimoPing?.getTime() ?? 0) -
              (getPingInfo(b).ultimoPing?.getTime() ?? 0)
        )
        .slice(0, MAX_PRIORITA),
    [filtrati]
  )

  const rilasci = useMemo(() => getProssimeScadenze(filtrati, 21).slice(0, 3), [filtrati])

  const code = useMemo(
    () => [
      {
        n: '01',
        nome: 'Da pingare',
        items: filtrati.filter((t) => getPingInfo(t).scaduto),
        href: '/tutti-i-ticket',
      },
      {
        n: '02',
        nome: 'In attesa di risposta dev',
        items: filtrati.filter((t) => t.stato === 'In attesa risposta Sviluppatore'),
        href: `/tutti-i-ticket?stato=${encodeURIComponent('In attesa risposta Sviluppatore')}`,
      },
      {
        n: '03',
        nome: 'In attesa di sviluppo',
        items: filtrati.filter((t) => t.stato === 'In attesa Sviluppo'),
        href: `/tutti-i-ticket?stato=${encodeURIComponent('In attesa Sviluppo')}`,
      },
    ],
    [filtrati]
  )

  return (
    <div className="flex flex-col gap-8">
      <section className="ui-kpis" aria-label="Riepilogo">
        <Link href="/tutti-i-ticket" className="ui-card ui-kpi">
          <span className="ui-label">Ticket attivi</span>
          <span className="num">{kpi.attivi}</span>
          <span className="ui-meta">Tutti i clienti</span>
        </Link>
        <Link href="/i-miei-ticket" className="ui-card ui-kpi">
          <span className="ui-label">Le mie attività</span>
          <span className="num">{kpi.mieAttivita}</span>
          <span className="ui-meta">Assegnate a te</span>
        </Link>
        <Link href="/tutti-gli-incident" className="ui-card ui-kpi">
          <span className="ui-label">I miei incident</span>
          <span className="num">{kpi.mieiIncident}</span>
          <span className="ui-meta">Ticket di tipo Incident assegnati a te</span>
        </Link>
        <Link href="/calendario" className="ui-card ui-kpi is-hero">
          <span className="ui-label">Rilasci in produzione</span>
          <span className="num">{kpi.rilasciProd}</span>
          <span className="ui-meta">
            Ultimi 30 giorni · {kpi.rilasciSettimana} questa settimana
          </span>
        </Link>
      </section>

      <div className="ui-toolbar" role="toolbar" aria-label="Filtri della home">
        <div className="ui-seg" role="group" aria-label="Ambito">
          <button type="button" aria-pressed={ambito === 'miei'} onClick={() => setAmbito('miei')}>
            I miei ticket
          </button>
          <button type="button" aria-pressed={ambito === 'tutti'} onClick={() => setAmbito('tutti')}>
            Tutti
          </button>
        </div>
        <label className="ui-pill-field">
          <span>Cliente</span>
          <select value={cliente} onChange={(e) => setCliente(e.target.value)}>
            <option value="">Tutti</option>
            {clienti.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <a href="#le-tue-card" className="ui-btn ui-btn-ghost ml-auto">
          Personalizza vista
        </a>
      </div>

      <div className="ui-grid-main">
        <section className="ui-card" aria-labelledby="h-prio">
          <div className="ui-card-head">
            <h2 id="h-prio" className="ui-card-title">
              Priorità di oggi
            </h2>
            <Link className="ui-link-arrow" href="/i-miei-ticket">
              Vedi tutte <Arrow />
            </Link>
          </div>
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th scope="col">Tag</th>
                  <th scope="col">Attività</th>
                  <th scope="col">Stato</th>
                  <th scope="col">Priorità</th>
                </tr>
              </thead>
              <tbody>
                {priorita.length > 0 ? (
                  priorita.map((t) => (
                    <tr key={t.id}>
                      <td className="tag">{t.n_tag || '–'}</td>
                      <td>
                        <Link href={`/ticket/${t.id}`} className="ui-row-link">
                          {t.titolo || 'Senza titolo'}
                        </Link>
                        <span className="ui-row-meta">
                          {[nomeCliente(t), pingLabel(t)].filter(Boolean).join(' · ')}
                        </span>
                      </td>
                      <td className="nowrap">
                        <StatusPill stato={t.stato} />
                      </td>
                      <td className="nowrap">
                        <PriorityTag priorita={t.priorita} />
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr className="empty-row">
                    <td colSpan={4}>
                      Nessuna attività aperta con questi filtri. Prova “Tutti” o un altro cliente.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {filtrati.length > priorita.length && (
            <p className="ui-meta mt-4 mb-0">
              Mostrate {priorita.length} su {filtrati.length}, ordinate per priorità.
            </p>
          )}
        </section>

        <div className="ui-stack">
          <TodoCard userId={userId} />

          <section className="ui-card" aria-labelledby="h-rel">
            <div className="ui-card-head">
              <h2 id="h-rel" className="ui-card-title">
                Prossimi rilasci
              </h2>
              <Link className="ui-link-arrow" href="/calendario">
                Calendario <Arrow />
              </Link>
            </div>
            {rilasci.length === 0 ? (
              <p className="ui-meta m-0">Nessun rilascio nelle prossime tre settimane.</p>
            ) : (
              rilasci.map((r) => (
                <div className="ui-rel" key={`${r.ticket.id}-${r.tipo}`}>
                  <div className="ui-rel-date" aria-hidden="true">
                    <span className="dw">{GIORNI3[r.data.getDay()]}</span>
                    <span className="dn">{r.data.getDate()}</span>
                  </div>
                  <div className="ui-rel-body">
                    <Link href={`/ticket/${r.ticket.id}`} className="ui-row-link">
                      {r.ticket.titolo || r.ticket.n_tag || 'Ticket'}
                    </Link>
                    <span className="ui-meta">
                      <span className="sr-only">Data: </span>
                      {r.data.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}
                      {r.ticket.n_tag ? ` · ${r.ticket.n_tag}` : ''}
                    </span>
                    <EnvPill ambiente={r.tipo === 'Produzione' ? 'Produzione' : 'Collaudo'} />
                  </div>
                </div>
              ))
            )}
          </section>
        </div>
      </div>

      <section className="flex flex-col gap-6" aria-labelledby="h-code">
        <div className="ui-section-head">
          <p className="ui-eyebrow">Da sbloccare</p>
          <h2 className="ui-h2" id="h-code">
            Code di lavoro
          </h2>
        </div>
        <div className="ui-lanes">
          {code.map((c) => (
            <div className="ui-card ui-lane" key={c.n}>
              <div className="ui-lane-h">
                <span className="n" aria-hidden="true">
                  {c.n}
                </span>
                <h3>{c.nome}</h3>
                <span className="c">
                  {c.items.length}
                  <span className="sr-only"> ticket</span>
                </span>
              </div>
              {c.items.length === 0 && <p className="ui-meta m-0">Coda vuota.</p>}
              {c.items.slice(0, 3).map((t) => (
                <Link key={t.id} href={`/ticket/${t.id}`} className="ui-lane-item">
                  <span className="t">{t.titolo || 'Senza titolo'}</span>
                  <span className="ui-meta">
                    {[t.n_tag, nomeCliente(t), pingLabel(t)].filter(Boolean).join(' · ')}
                  </span>
                </Link>
              ))}
              <Link className="ui-link-arrow mt-auto" href={c.href}>
                Apri la coda <Arrow />
              </Link>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
