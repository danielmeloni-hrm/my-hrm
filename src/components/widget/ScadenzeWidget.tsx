'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { WIDGET_COMPONENTS } from '@/components/home/widgets'

/**
 * Scadenze dei rilasci (collaudo e produzione, prossimi 14 giorni): la
 * stessa card della Home, ma legge da sola solo i ticket con date di rilascio.
 */

const supabase = createClient()

export default function ScadenzeWidget() {
  const [tickets, setTickets] = useState<Record<string, unknown>[] | null>(null)
  const [errore, setErrore] = useState<string | null>(null)

  useEffect(() => {
    let attivo = true
    const dal = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10)
    const filtro = `rilascio_in_collaudo.gte.${dal},rilascio_in_produzione.gte.${dal}`

    async function carica() {
      let res = await supabase.from('ticket').select('*, clienti(nome)').or(filtro).limit(300)
      if (res.error) res = await supabase.from('ticket').select('*').or(filtro).limit(300)
      if (!attivo) return
      if (res.error) {
        console.error('Widget scadenze, errore lettura:', res.error.message)
        setErrore(res.error.message)
        return
      }
      setTickets((res.data ?? []) as Record<string, unknown>[])
    }
    void carica()
    return () => {
      attivo = false
    }
  }, [])

  if (errore) return <p className="ui-banner m-0">{errore}</p>
  if (!tickets) return <p className="ui-meta m-0 p-4 text-[var(--ui-fg-2)]">Caricamento delle scadenze…</p>

  const Componente = WIDGET_COMPONENTS.prossime_scadenze
  return <Componente data={{ tickets, profili: [], userId: null }} />
}
