'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import AppPage from '@/components/ui/AppPage'
import HomeDashboard from '@/components/home/HomeDashboard'
import { clientiAttivi, nomeCliente, type Ambito } from '@/components/home/HomeOverview'
import type { HomeData } from '@/components/home/widgets'
import { useRealtimeTable } from '@/hooks/useRealtimeTable'

/**
 * `ticket` ha più chiavi esterne verso `profili` (assignee, utente_id): in quel
 * caso PostgREST rifiuta l'embed ambiguo. Proviamo con le relazioni e, se
 * fallisce, ricadiamo su una select semplice risolvendo i clienti a mano.
 */
const TICKET_SELECT_WITH_RELATIONS = '*, clienti(nome)'

/** Saluto in base all'ora del browser (non del build). */
function useSaluto() {
  const [saluto, setSaluto] = useState('Ciao')
  useEffect(() => {
    const ora = new Date().getHours()
    setSaluto(ora < 13 ? 'Buongiorno' : ora < 18 ? 'Buon pomeriggio' : 'Buonasera')
  }, [])
  return saluto
}

export default function HomePage() {
  const supabase = useMemo(() => createClient(), [])

  const [tickets, setTickets] = useState<any[]>([])
  const [profili, setProfili] = useState<any[]>([])
  const [userId, setUserId] = useState<string | null>(null)
  const [nomeUtente, setNomeUtente] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [errore, setErrore] = useState<string | null>(null)
  /**
   * La Home mostra i ticket assegnati a chi la sta guardando; "Tutti"
   * allarga al team. La scelta resta salvata nel browser.
   */
  const [ambito, setAmbitoState] = useState<Ambito>('miei')
  useEffect(() => {
    try {
      if (window.localStorage.getItem('myhrm-home-ambito') === 'tutti') setAmbitoState('tutti')
    } catch {
      /* archivio del browser non disponibile */
    }
  }, [])
  const setAmbito = (valore: Ambito) => {
    setAmbitoState(valore)
    try {
      window.localStorage.setItem('myhrm-home-ambito', valore)
    } catch {
      /* archivio del browser non disponibile */
    }
  }
  /** Orario dell'ultimo caricamento riuscito dei ticket. */
  const [syncedAt, setSyncedAt] = useState<Date | null>(null)

  const fetchTickets = useCallback(async () => {
    const conRelazioni = await supabase
      .from('ticket')
      .select(TICKET_SELECT_WITH_RELATIONS)
      .order('creato_at', { ascending: false })

    if (!conRelazioni.error) {
      setErrore(null)
      setTickets(conRelazioni.data ?? [])
      setSyncedAt(new Date())
      return
    }

    console.warn(
      'Embed clienti non disponibile, uso il fallback:',
      conRelazioni.error.message
    )

    const [ticketResult, clientiResult] = await Promise.all([
      supabase.from('ticket').select('*').order('creato_at', { ascending: false }),
      supabase.from('clienti').select('*'),
    ])

    if (ticketResult.error) {
      console.error('Errore caricamento ticket home:', ticketResult.error)
      setErrore(ticketResult.error.message)
      return
    }

    if (clientiResult.error) {
      console.warn('Errore caricamento clienti:', clientiResult.error.message)
    }

    const nomePerCliente = new Map(
      (clientiResult.data ?? []).map((cliente: any) => [
        cliente.id,
        cliente.nome ?? cliente.ragione_sociale ?? cliente.nome_cliente ?? null,
      ])
    )

    setErrore(null)
    setTickets(
      (ticketResult.data ?? []).map((ticket: any) => ({
        ...ticket,
        clienti: ticket.cliente_id
          ? { nome: nomePerCliente.get(ticket.cliente_id) ?? null }
          : null,
      }))
    )
    setSyncedAt(new Date())
  }, [supabase])

  useEffect(() => {
    async function fetchData() {
      setLoading(true)

      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (user) {
        setUserId(user.id)

        const { data: profile, error: profileError } = await supabase
          .from('profili')
          .select('nome, nome_completo, email')
          .eq('id', user.id)
          .maybeSingle()

        if (profileError) {
          console.error('Errore caricamento profilo:', profileError)
        }

        setNomeUtente(
          profile?.nome ||
            profile?.nome_completo?.split(' ')[0] ||
            profile?.email?.split('@')[0] ||
            user.email?.split('@')[0] ||
            null
        )
      }

      const [{ data: profiliData, error: profiliError }] = await Promise.all([
        supabase.from('profili').select('id, nome, nome_completo, email, ruolo'),
        fetchTickets(),
      ])

      if (profiliError) {
        console.error('Errore caricamento profili:', profiliError)
      }

      setProfili(profiliData ?? [])
      setLoading(false)
    }

    fetchData()
  }, [supabase, fetchTickets])

  useRealtimeTable({
    supabase,
    table: 'ticket',
    onChange: fetchTickets,
  })

  const ticketDellAmbito = useMemo(
    () =>
      ambito === 'miei' && userId
        ? tickets.filter((t) => String(t.assignee ?? '') === userId)
        : tickets,
    [tickets, ambito, userId]
  )

  /** Filtro Cliente: vale per tutte le card sui ticket. Resta salvato nel browser. */
  const [cliente, setClienteState] = useState('')
  useEffect(() => {
    try {
      setClienteState(window.localStorage.getItem('myhrm-home-cliente') ?? '')
    } catch {
      /* archivio del browser non disponibile */
    }
  }, [])
  const setCliente = (valore: string) => {
    setClienteState(valore)
    try {
      window.localStorage.setItem('myhrm-home-cliente', valore)
    } catch {
      /* archivio del browser non disponibile */
    }
  }
  const clienti = useMemo(() => clientiAttivi(ticketDellAmbito), [ticketDellAmbito])
  // Un cliente salvato che non ha più ticket attivi non deve svuotare la Home.
  const clienteAttivo = cliente && clienti.includes(cliente) ? cliente : ''

  /** Filtro Tipologia (solo per questa visita). */
  const [tipologia, setTipologia] = useState('')
  const tipologie = useMemo(
    () =>
      Array.from(new Set(ticketDellAmbito.map((t) => String(t.tipologia_ticket ?? '')).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, 'it')
      ),
    [ticketDellAmbito]
  )

  const ticketVisibili = useMemo(
    () =>
      ticketDellAmbito.filter(
        (t) =>
          (!clienteAttivo || nomeCliente(t) === clienteAttivo) &&
          (!tipologia || String(t.tipologia_ticket ?? '') === tipologia)
      ),
    [ticketDellAmbito, clienteAttivo, tipologia]
  )

  const data: HomeData = useMemo(
    () => ({ tickets: ticketVisibili, profili, userId, ambito }),
    [ticketVisibili, profili, userId, ambito]
  )

  const saluto = useSaluto()
  const titolo = `${saluto}${nomeUtente ? ` ${nomeUtente}` : ''},`

  const azioni = (
    <>
      <div className="ui-seg" role="group" aria-label="Ticket mostrati nella Home">
        <button type="button" aria-pressed={ambito === 'miei'} onClick={() => setAmbito('miei')}>
          I miei ticket
        </button>
        <button type="button" aria-pressed={ambito === 'tutti'} onClick={() => setAmbito('tutti')}>
          Tutto il team
        </button>
      </div>
      <label className="ui-pill-field">
        <span>Cliente</span>
        <select value={clienteAttivo} onChange={(e) => setCliente(e.target.value)}>
          <option value="">Tutti</option>
          {clienti.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
      {tipologie.length > 0 && (
        <label className="ui-pill-field">
          <span>Tipologia</span>
          <select value={tipologia} onChange={(e) => setTipologia(e.target.value)}>
            <option value="">Tutte</option>
            {tipologie.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      )}
    <Link href="/new_ticket" className="ui-btn ui-btn-primary">
      Crea attività
      <span className="arr" aria-hidden="true">
        →
      </span>
    </Link>
    </>
  )

  if (loading) {
    return (
      <AppPage title={titolo} titleAccent="ecco la tua giornata." actions={azioni}>
        <p className="ui-meta" role="status">
          Caricamento dei ticket…
        </p>
      </AppPage>
    )
  }

  return (
    <AppPage
      title={titolo}
      titleAccent="ecco la tua giornata."
      syncedAt={errore ? null : syncedAt}
      actions={azioni}
    >
      {errore && (
        <p className="ui-card mb-6 text-[var(--ui-danger-text)]" role="alert">
          Non sono riuscito a caricare i ticket: {errore}. Ricarica la pagina per riprovare.
        </p>
      )}

      <HomeDashboard data={data} />
    </AppPage>
  )
}
