'use client'

import Link from 'next/link'
import StatusPill, { PriorityTag } from '@/components/ui/StatusPill'
import type { TicketLike } from '@/lib/home-widgets'

/**
 * La riga di un ticket, uguale in tutte le card a elenco della Home:
 * TAG (monospaziato) e titolo, a destra stato, priorità o un'etichetta;
 * sotto una riga di informazioni e, se c'è, la nota importante (2 righe).
 */

export type TonoRiga = 'danger' | 'honey' | 'link' | 'ok' | undefined

export default function RigaTicket({
  ticket,
  mostraTag = true,
  mostraTitolo = true,
  stato = false,
  priorita = false,
  badge,
  tono,
  meta = [],
  nota,
}: {
  ticket: TicketLike
  mostraTag?: boolean
  mostraTitolo?: boolean
  /** Mostra lo stato del ticket a destra. */
  stato?: boolean
  /** Mostra la priorità del ticket a destra. */
  priorita?: boolean
  /** Etichetta a destra, per esempio "3 gg" o "Scaduto". */
  badge?: string
  tono?: TonoRiga
  /** Informazioni sulla seconda riga, separate da "·". */
  meta?: string[]
  /** Nota importante, al massimo su due righe. */
  nota?: string | null
}) {
  const infoMeta = meta.filter((m) => m && m !== '—')
  const testoNota = String(nota ?? '').trim()
  const haTesta = (mostraTag && ticket.n_tag) || mostraTitolo

  return (
    <Link href={`/ticket/${ticket.id}`} className="ui-tk">
      {(haTesta || stato || priorita || badge) && (
        <span className="ui-tk-top">
          {mostraTag && ticket.n_tag && <span className="ui-tk-tag">{ticket.n_tag}</span>}
          {mostraTitolo && <span className="ui-tk-title">{ticket.titolo || 'Senza titolo'}</span>}
          {(stato || priorita || badge) && (
            <span className="ui-tk-side">
              {stato && <StatusPill stato={ticket.stato} />}
              {priorita && <PriorityTag priorita={ticket.priorita} />}
              {badge && (
                <span className="ui-chip ui-chip-sm" data-tone={tono}>
                  {badge}
                </span>
              )}
            </span>
          )}
        </span>
      )}
      {infoMeta.length > 0 && <span className="ui-tk-meta">{infoMeta.join(' · ')}</span>}
      {testoNota && (
        <span className="ui-tk-nota">
          <b>Nota</b> {testoNota}
        </span>
      )}
    </Link>
  )
}
