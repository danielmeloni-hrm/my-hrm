'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import StatusPill, { EnvPill, PriorityTag } from '@/components/ui/StatusPill'
import RigaTicket from '@/components/home/RigaTicket'
import {
  getPingInfo,
  getProssimeScadenze,
  isTicketAperto,
  type TicketLike,
} from '@/lib/home-widgets'
import { PRIORITA_NUMBER_MAP } from '@/components/parametri_ticket/attivita'
import { rilasciDaTicket } from '@/lib/rilasci'

/**
 * Le card "di oggi" della Home (gruppo "Oggi" del catalogo): riepilogo,
 * priorità, to do, prossimi rilasci e code di lavoro. Ricevono i ticket già
 * filtrati dalla pagina (I miei / Tutto il team e Cliente): nessuna query.
 * Il titolo lo mostra la card della Home: qui c'è solo il contenuto.
 */

type Props = {
  tickets: TicketLike[]
  userId: string | null
  /** Ticket mostrati: solo i propri (default) o di tutto il team. */
  ambito?: Ambito
}

export type Ambito = 'miei' | 'tutti'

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

export function TodoOggi({ userId }: { userId: string | null }) {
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
    <div className="ui-oggi">
      <p className="ui-meta m-0 mb-2">
        {fatte} / {voci.length} fatte
      </p>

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
    </div>
  )
}

/* ---------------- Calcoli condivisi ---------------- */

function useAttivi(tickets: TicketLike[]) {
  return useMemo(() => tickets.filter(isAttivo), [tickets])
}

/* ---------------- Riepilogo (KPI) ---------------- */

export function KpiRiepilogo({ tickets, userId, ambito = 'miei' }: Props) {
  const attivi = useAttivi(tickets)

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

  return (
    <div className="ui-kpis ui-kpis-card" role="group" aria-label="Riepilogo">
      <Link href="/tutti-i-ticket" className="ui-kpi">
        <span className="ui-label">{ambito === 'miei' ? 'I miei ticket attivi' : 'Ticket attivi'}</span>
        <span className="num">{kpi.attivi}</span>
        <span className="ui-meta">{ambito === 'miei' ? 'Assegnati a te' : 'Tutto il team'}</span>
      </Link>
      <Link href="/i-miei-ticket" className="ui-kpi">
        <span className="ui-label">Le mie attività</span>
        <span className="num">{kpi.mieAttivita}</span>
        <span className="ui-meta">Assegnate a te</span>
      </Link>
      <Link href="/tutti-gli-incident" className="ui-kpi">
        <span className="ui-label">I miei incident</span>
        <span className="num">{kpi.mieiIncident}</span>
        <span className="ui-meta">Incident assegnati a te</span>
      </Link>
      <Link href="/calendario" className="ui-kpi is-hero">
        <span className="ui-label">Rilasci in produzione</span>
        <span className="num">{kpi.rilasciProd}</span>
        <span className="ui-meta">
          Ultimi 30 giorni · {kpi.rilasciSettimana} questa settimana
        </span>
      </Link>
    </div>
  )
}

/* ---------------- Priorità di oggi ---------------- */

export function PrioritaOggi({ tickets }: Props) {
  const attivi = useAttivi(tickets)
  const priorita = useMemo(
    () =>
      [...attivi]
        .sort(
          (a, b) =>
            pesoPriorita(b) - pesoPriorita(a) ||
            (a.numero_priorita ?? 99) - (b.numero_priorita ?? 99) ||
            (getPingInfo(a).ultimoPing?.getTime() ?? 0) - (getPingInfo(b).ultimoPing?.getTime() ?? 0)
        )
        .slice(0, MAX_PRIORITA),
    [attivi]
  )

  return (
    <div className="ui-oggi">
      <div className="ui-table-wrap" data-no-top-scroll>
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
                    <span className="ui-row-meta">{[nomeCliente(t), pingLabel(t)].filter(Boolean).join(' · ')}</span>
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
                <td colSpan={4}>Nessuna attività aperta con questi filtri. Prova “Tutto il team” o un altro cliente.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="ui-meta mt-3 mb-0 flex flex-wrap items-center justify-between gap-2">
        <span>{attivi.length > priorita.length ? `Mostrate ${priorita.length} su ${attivi.length}, per priorità.` : `${attivi.length} attività aperte.`}</span>
        <Link className="ui-link-arrow !min-h-0" href="/i-miei-ticket">
          Vedi tutte <Arrow />
        </Link>
      </p>
    </div>
  )
}

/* ---------------- Prossimi rilasci ---------------- */

export function ProssimiRilasci({ tickets }: Props) {
  const attivi = useAttivi(tickets)
  const rilasci = useMemo(() => getProssimeScadenze(attivi, 21).slice(0, 5), [attivi])

  return (
    <div className="ui-oggi">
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
      <Link className="ui-link-arrow mt-2" href="/calendario">
        Calendario <Arrow />
      </Link>
    </div>
  )
}

/* ---------------- Code di lavoro ---------------- */

export function CodeLavoro({ tickets }: Props) {
  const attivi = useAttivi(tickets)
  const code = useMemo(
    () => [
      { n: '01', nome: 'Da pingare', items: attivi.filter((t) => getPingInfo(t).scaduto), href: '/tutti-i-ticket' },
      {
        n: '02',
        nome: 'In attesa di risposta dev',
        items: attivi.filter((t) => t.stato === 'In attesa risposta Sviluppatore'),
        href: `/tutti-i-ticket?stato=${encodeURIComponent('In attesa risposta Sviluppatore')}`,
      },
      {
        n: '03',
        nome: 'In attesa di sviluppo',
        items: attivi.filter((t) => t.stato === 'In attesa Sviluppo'),
        href: `/tutti-i-ticket?stato=${encodeURIComponent('In attesa Sviluppo')}`,
      },
    ],
    [attivi]
  )

  return (
    <div className="ui-lanes ui-lanes-card">
      {code.map((c) => (
        <div className="ui-lane" key={c.n}>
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
            <RigaTicket key={t.id} ticket={t} stato meta={[nomeCliente(t), pingLabel(t)]} />
          ))}
          <Link className="ui-link-arrow mt-auto" href={c.href}>
            Apri la coda <Arrow />
          </Link>
        </div>
      ))}
    </div>
  )
}

/** Nomi dei clienti dei ticket attivi, per il filtro in alto della Home. */
export function clientiAttivi(tickets: TicketLike[]) {
  return Array.from(new Set(tickets.filter(isAttivo).map(nomeCliente).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'it'))
}

export { nomeCliente }
