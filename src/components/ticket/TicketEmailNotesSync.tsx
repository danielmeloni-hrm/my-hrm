'use client'

import { useEffect, useRef } from 'react'
import { toast } from '@/lib/toast'

/**
 * All'apertura del ticket chiede all'API di analizzare le email nuove e di
 * aggiungere alla storia le note importanti. Non mostra nulla: se ci sono
 * note nuove aggiorna la storia della pagina e lo dice con un avviso.
 * L'ultima email analizzata si ricorda su questo dispositivo, così la
 * stessa email non viene rianalizzata a ogni apertura.
 */
export default function TicketEmailNotesSync({
  ticketId,
  nTag,
  onStoria,
}: {
  ticketId: string
  nTag?: string | null
  onStoria: (storia: string[]) => void
}) {
  const avviato = useRef<string | null>(null)

  useEffect(() => {
    if (!ticketId || !nTag || avviato.current === ticketId) return
    avviato.current = ticketId

    // v2: dopo l'aggiunta delle risposte le email recenti vanno rilette una volta.
    const chiave = `myhrm-mailai:v2:${ticketId}`
    let dopo: string | null = null
    try {
      dopo = localStorage.getItem(chiave)
    } catch {
      dopo = null
    }

    fetch('/api/ai/ticket-email-notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticketId, dopo }),
    })
      .then((res) => res.json().catch(() => null))
      .then((json) => {
        if (!json?.ok) {
          if (json?.message) console.warn('Note dalle email:', json.message)
          return
        }

        if (json.analizzateFinoA) {
          try {
            localStorage.setItem(chiave, json.analizzateFinoA)
          } catch {
            // Senza localStorage le email già analizzate vengono comunque saltate.
          }
        }

        if (Array.isArray(json.storia)) onStoria(json.storia)

        if (json.aggiunte > 0) {
          toast(
            json.aggiunte === 1
              ? 'Aggiunta 1 nota dalle email alla storia.'
              : `Aggiunte ${json.aggiunte} note dalle email alla storia.`
          )
        }
      })
      .catch(() => {
        // Non bloccante: si riprova alla prossima apertura del ticket.
      })
  }, [ticketId, nTag, onStoria])

  return null
}
