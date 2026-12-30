'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { BookOpen, Check, ChevronDown, ExternalLink, RefreshCw, Search, X } from 'lucide-react'
import { toast } from '@/lib/toast'
import { confirmDialog } from '@/lib/dialogs'
import { createClient } from '@/lib/supabase'
import { useRealtimeTable } from '@/hooks/useRealtimeTable'
import AppPage from '@/components/ui/AppPage'

/**
 * Knowledge per cliente: flussi concordati, procedure, guide, documenti
 * operativi, riferimenti e repository. Tabella `knowledge`
 * (supabase/knowledge.sql), leggibile solo dagli account @hrm.group con
 * email confermata. Le schede si modificano dal Table Editor di Supabase.
 */

type Scheda = {
  id: string
  tipo: string
  titolo: string
  sintesi: string
  contenuto: string
  parole_chiave: string
  cliente: string
  strumenti: string[]
  stato: string
  referente: string | null
  fonte: string | null
  url: string | null
  aggiornato_il: string | null
  schema_svg: string | null
}

type Ordine = 'recenti' | 'vecchi' | 'nome'

type Proposta = {
  id: string
  scheda_id: string | null
  fonte_tipo: 'drive' | 'email' | 'github' | 'onedrive'
  fonte_rif: string
  fonte_titolo: string | null
  fonte_url: string | null
  fonte_modificata_il: string | null
  proposta: Partial<Scheda>
  motivo: string
  created_at: string
}

type EsitoFonte = { controllate: number; cambiate: number; proposte: number; note: string[] }
type ReportSync = {
  iniziato: string
  completo: boolean
  drive: EsitoFonte
  email: EsitoFonte
  github: EsitoFonte
  onedrive: EsitoFonte
}

const NOME_FONTE: Record<Proposta['fonte_tipo'], string> = {
  drive: 'Google Drive',
  email: 'Email',
  github: 'GitHub',
  onedrive: 'OneDrive',
}

const CAMPI_CONFRONTO: { campo: keyof Scheda; etichetta: string }[] = [
  { campo: 'titolo', etichetta: 'Titolo' },
  { campo: 'sintesi', etichetta: 'Sintesi' },
  { campo: 'contenuto', etichetta: 'Contenuto' },
  { campo: 'stato', etichetta: 'Stato' },
  { campo: 'strumenti', etichetta: 'Strumenti' },
  { campo: 'referente', etichetta: 'Referente' },
  { campo: 'parole_chiave', etichetta: 'Parole chiave' },
  { campo: 'fonte', etichetta: 'Fonte' },
  { campo: 'aggiornato_il', etichetta: 'Aggiornato il' },
]

const comeTesto = (v: unknown) => (Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v))

const TIPI: { value: string; label: string }[] = [
  { value: 'Flusso', label: 'Flussi' },
  { value: 'Procedura', label: 'Procedure' },
  { value: 'Guida', label: 'Guide' },
  { value: 'Documento operativo', label: 'Documenti operativi' },
  { value: 'Riferimento', label: 'Riferimenti' },
  { value: 'Repository', label: 'Repository' },
]

const CHIAVE_CLIENTE = 'myhrm-knowledge-cliente'

const STOPWORDS = new Set(
  'il lo la i gli le un una di da in su per con e a che cosa come faccio posso solo del dei nei mi si non sui sul'.split(
    ' '
  )
)

const normalizza = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const testoRicerca = (s: Scheda) =>
  normalizza(
    [
      s.titolo,
      s.sintesi,
      s.contenuto,
      s.parole_chiave,
      s.stato,
      s.tipo,
      s.referente ?? '',
      ...(s.strumenti ?? []),
    ].join(' ')
  )

const formattaData = (d: string | null) =>
  d
    ? new Date(`${d}T12:00:00`).toLocaleDateString('it-IT', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : 'Data non rilevata'

/** Tono del pallino di stato, dai colori di stato del design system. */
function tonoStato(stato: string) {
  const s = stato.toLowerCase()
  if (s === 'attivo' || s === 'concordato') return 'ok'
  if (s === 'in valutazione') return 'work'
  if (s === 'incompleto') return 'danger'
  return 'warn' // Da verificare, Da allineare
}

/** Lo schema passa da <img>: eventuali script dentro l'SVG non vengono eseguiti. */
const svgToSrc = (svg: string) => {
  const conNs = svg.includes('xmlns=')
    ? svg
    : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(conNs)}`
}

function tabellaMancante(err: { code?: string; message?: string } | null) {
  if (!err) return false
  return err.code === '42P01' || err.code === 'PGRST205' || /relation .*knowledge/i.test(err.message ?? '')
}

export default function KnowledgePage() {
  const supabase = useMemo(() => createClient(), [])

  const [schede, setSchede] = useState<Scheda[]>([])
  const [caricamento, setCaricamento] = useState(true)
  const [errore, setErrore] = useState<string | null>(null)
  const [daConfigurare, setDaConfigurare] = useState(false)

  const [cliente, setClienteState] = useState('')
  const [query, setQuery] = useState('')
  const [tipo, setTipo] = useState('')
  const [strumento, setStrumento] = useState('')
  const [stato, setStato] = useState('')
  const [ordine, setOrdine] = useState<Ordine>('recenti')
  const [aperte, setAperte] = useState<string[]>([])

  const [proposte, setProposte] = useState<Proposta[]>([])
  const [proposteAttive, setProposteAttive] = useState(true)
  const [mostraProposte, setMostraProposte] = useState(false)
  const [inDecisione, setInDecisione] = useState<string | null>(null)
  const [ultimoSync, setUltimoSync] = useState<ReportSync | null>(null)
  const [sincronizzo, setSincronizzo] = useState(false)

  const carica = useCallback(async () => {
    const { data, error } = await supabase
      .from('knowledge')
      .select(
        'id, tipo, titolo, sintesi, contenuto, parole_chiave, cliente, strumenti, stato, referente, fonte, url, aggiornato_il, schema_svg'
      )

    if (error) {
      if (tabellaMancante(error)) setDaConfigurare(true)
      else {
        console.error('Errore caricamento knowledge:', error.message, error)
        setErrore(error.message)
      }
    } else {
      setDaConfigurare(false)
      setErrore(null)
      setSchede(
        ((data ?? []) as Scheda[]).map((s) => ({
          ...s,
          strumenti: Array.isArray(s.strumenti) ? s.strumenti : [],
        }))
      )
    }
    setCaricamento(false)
  }, [supabase])

  const caricaProposte = useCallback(async () => {
    const [p, st] = await Promise.all([
      supabase
        .from('knowledge_proposte')
        .select('id, scheda_id, fonte_tipo, fonte_rif, fonte_titolo, fonte_url, fonte_modificata_il, proposta, motivo, created_at')
        .eq('stato', 'in_attesa')
        .order('created_at', { ascending: false }),
      supabase.from('knowledge_fonti_stato').select('dettaglio').eq('chiave', 'sync:ultimo').maybeSingle(),
    ])

    if (p.error) {
      // Tabella non ancora creata (knowledge_sync.sql): il pannello resta nascosto.
      if (tabellaMancante(p.error)) setProposteAttive(false)
      else console.error('Errore proposte knowledge:', p.error.message, p.error)
      return
    }
    setProposteAttive(true)
    setProposte((p.data ?? []) as Proposta[])

    if (!st.error && st.data?.dettaglio) {
      try {
        setUltimoSync(JSON.parse(st.data.dettaglio) as ReportSync)
      } catch {
        /* dettaglio non leggibile */
      }
    }
  }, [supabase])

  useEffect(() => {
    void carica()
    void caricaProposte()
  }, [carica, caricaProposte])

  useRealtimeTable({
    supabase,
    table: 'knowledge_proposte',
    enabled: !caricamento && proposteAttive,
    onChange: () => void caricaProposte(),
  })

  const aggiornaOra = async () => {
    setSincronizzo(true)
    try {
      const res = await fetch('/api/knowledge/sync', { method: 'POST' })
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; report?: ReportSync }
      if (!res.ok || !json.ok || !json.report) {
        toast(json.message ? `Aggiornamento non riuscito: ${json.message}` : 'Aggiornamento non riuscito.', 'error')
        return
      }
      const r = json.report
      const nuove = r.drive.proposte + r.email.proposte + r.github.proposte + r.onedrive.proposte
      const controllate = r.drive.controllate + r.email.controllate + r.github.controllate + r.onedrive.controllate
      setUltimoSync(r)
      toast(
        `${controllate} fonti controllate, ${nuove === 1 ? '1 proposta nuova' : `${nuove} proposte nuove`}${
          r.completo ? '.' : '. Restano fonti da controllare: ripeti più tardi.'
        }`
      )
      await caricaProposte()
      if (nuove > 0) setMostraProposte(true)
    } catch {
      toast('Aggiornamento non riuscito: connessione interrotta.', 'error')
    } finally {
      setSincronizzo(false)
    }
  }

  const decidi = async (p: Proposta, accetta: boolean) => {
    if (!accetta) {
      const ok = await confirmDialog({
        title: 'Scartare la proposta?',
        message: 'La scheda resta com’è. Se la fonte cambia ancora, arriverà una proposta nuova.',
        confirmLabel: 'Scarta',
        tone: 'danger',
      })
      if (!ok) return
    }
    setInDecisione(p.id)
    const { error } = await supabase.rpc(accetta ? 'knowledge_accetta_proposta' : 'knowledge_scarta_proposta', {
      p_id: p.id,
    })
    setInDecisione(null)
    if (error) {
      console.error('Errore decisione proposta:', error.message, error)
      toast(`Operazione non riuscita: ${error.message}`, 'error')
      return
    }
    setProposte((prev) => prev.filter((x) => x.id !== p.id))
    toast(accetta ? (p.scheda_id ? 'Scheda aggiornata.' : 'Scheda creata.') : 'Proposta scartata.')
    if (accetta) void carica()
  }

  useRealtimeTable({
    supabase,
    table: 'knowledge',
    enabled: !caricamento && !daConfigurare,
    onChange: () => void carica(),
    onReconnect: () => void carica(),
  })

  /** Clienti che hanno almeno una scheda. */
  const clienti = useMemo(
    () => Array.from(new Set(schede.map((s) => s.cliente).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'it')),
    [schede]
  )

  // Cliente iniziale: ?cliente=… nell'indirizzo, poi l'ultimo scelto, poi il primo.
  useEffect(() => {
    if (clienti.length === 0) return
    if (cliente && clienti.includes(cliente)) return
    let scelto = ''
    try {
      scelto =
        new URLSearchParams(window.location.search).get('cliente') ||
        window.localStorage.getItem(CHIAVE_CLIENTE) ||
        ''
    } catch {
      /* archivio del browser non disponibile */
    }
    setClienteState(clienti.includes(scelto) ? scelto : clienti[0])
  }, [clienti, cliente])

  const setCliente = (valore: string) => {
    setClienteState(valore)
    setTipo('')
    setStrumento('')
    setStato('')
    setAperte([])
    try {
      window.localStorage.setItem(CHIAVE_CLIENTE, valore)
      const url = new URL(window.location.href)
      url.searchParams.set('cliente', valore)
      window.history.replaceState(null, '', url.toString())
    } catch {
      /* archivio del browser non disponibile */
    }
  }

  const delCliente = useMemo(
    () => schede.filter((s) => s.cliente === cliente).map((s) => ({ s, testo: testoRicerca(s) })),
    [schede, cliente]
  )

  const proposteCliente = useMemo(() => {
    const idDelCliente = new Set(delCliente.map(({ s }) => s.id))
    return proposte.filter((p) =>
      p.scheda_id ? idDelCliente.has(p.scheda_id) : !p.proposta.cliente || p.proposta.cliente === cliente
    )
  }, [proposte, delCliente, cliente])

  const valori = (fn: (s: Scheda) => string[]) =>
    [...new Set(delCliente.flatMap(({ s }) => fn(s)))].sort((a, b) => a.localeCompare(b, 'it'))

  // Tutti i filtri tranne il tipo: servono anche per i conteggi dei tipi.
  const filtrate = useMemo(() => {
    const parole = normalizza(query)
      .split(/[^a-z0-9_]+/)
      .filter((p) => p.length > 1 && !STOPWORDS.has(p))

    return delCliente
      .filter(
        ({ s, testo }) =>
          (!strumento || s.strumenti.includes(strumento)) &&
          (!stato || s.stato === stato) &&
          parole.every((p) => testo.includes(p))
      )
      .map(({ s }) => s)
  }, [delCliente, query, strumento, stato])

  const risultati = useMemo(() => {
    const lista = filtrate.filter((s) => !tipo || s.tipo === tipo)
    return lista.sort((a, b) => {
      if (ordine === 'nome') return a.titolo.localeCompare(b.titolo, 'it')
      if (!a.aggiornato_il) return 1
      if (!b.aggiornato_il) return -1
      return ordine === 'recenti'
        ? b.aggiornato_il.localeCompare(a.aggiornato_il)
        : a.aggiornato_il.localeCompare(b.aggiornato_il)
    })
  }, [filtrate, tipo, ordine])

  const filtriAttivi = Boolean(query || tipo || strumento || stato)

  const azzera = () => {
    setQuery('')
    setTipo('')
    setStrumento('')
    setStato('')
  }

  const alterna = (id: string) =>
    setAperte((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  const selettoreCliente = (
    <label className="ui-pill-field ui-kn-cliente">
      <span>Knowledge di</span>
      <select
        value={cliente}
        onChange={(e) => setCliente(e.target.value)}
        disabled={clienti.length === 0}
        aria-label="Cliente della knowledge"
      >
        {clienti.length === 0 && <option value="">Nessun cliente</option>}
        {clienti.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    </label>
  )

  if (caricamento) {
    return (
      <AppPage title="Knowledge" icon={<BookOpen className="h-5 w-5" />}>
        <p className="ui-meta" role="status">
          Caricamento della knowledge…
        </p>
      </AppPage>
    )
  }

  if (daConfigurare) {
    return (
      <AppPage title="Knowledge" icon={<BookOpen className="h-5 w-5" />}>
        <div className="ui-card">
          <h2 className="ui-card-title">Manca la tabella della knowledge</h2>
          <p className="mt-3 text-[var(--ui-fg-2)]">
            Esegui nel SQL Editor di Supabase prima <code>supabase/knowledge.sql</code>, poi il file
            riservato con i contenuti, e ricarica la pagina.
          </p>
        </div>
      </AppPage>
    )
  }

  return (
    <AppPage
      title="Knowledge"
      subtitle={
        cliente
          ? `${delCliente.length} schede di ${cliente}: flussi, procedure, guide e repository`
          : 'Flussi, procedure, guide e repository per cliente'
      }
      icon={<BookOpen className="h-5 w-5" />}
      maxWidth="full"
      actions={
        <>
          {selettoreCliente}
          {proposteAttive && (
            <>
              <button
                type="button"
                className={`ui-btn ui-btn-sm ${proposteCliente.length ? 'ui-btn-primary' : 'ui-btn-ghost'}`}
                aria-expanded={mostraProposte}
                onClick={() => setMostraProposte((v) => !v)}
              >
                {proposteCliente.length === 1 ? '1 proposta' : `${proposteCliente.length} proposte`} da rivedere
              </button>
              <button
                type="button"
                className="ui-btn ui-btn-sm ui-btn-ghost"
                onClick={aggiornaOra}
                disabled={sincronizzo}
                title="Controlla adesso Drive, email, GitHub e OneDrive"
              >
                <RefreshCw size={14} aria-hidden="true" className={sincronizzo ? 'animate-spin' : ''} />
                {sincronizzo ? 'Controllo le fonti…' : 'Aggiorna ora'}
              </button>
            </>
          )}
        </>
      }
    >
      {proposteAttive && mostraProposte && (
        <section className="ui-kn-proposte mb-6" aria-label="Proposte da rivedere">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="ui-card-title">Proposte da rivedere</h2>
            {ultimoSync && (
              <p className="ui-meta m-0 text-[12px] text-[var(--ui-fg-2)]">
                Ultimo controllo:{' '}
                {new Date(ultimoSync.iniziato).toLocaleString('it-IT', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            )}
          </div>

          {ultimoSync && (
            <ul className="ui-kn-note">
              {(['drive', 'email', 'github', 'onedrive'] as const).flatMap((f) =>
                ultimoSync[f].note.map((n, i) => (
                  <li key={`${f}-${i}`}>
                    <b>{NOME_FONTE[f]}:</b> {n}
                  </li>
                ))
              )}
            </ul>
          )}

          {proposteCliente.length === 0 ? (
            <p className="ui-empty">Nessuna proposta in attesa per {cliente || 'questo cliente'}.</p>
          ) : (
            <div className="flex flex-col gap-4">
              {proposteCliente.map((p) => {
                const scheda = p.scheda_id ? schede.find((s) => s.id === p.scheda_id) ?? null : null
                const campi = CAMPI_CONFRONTO.filter(({ campo }) => campo in p.proposta)
                return (
                  <article key={p.id} className="ui-kn-proposta">
                    <header className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="ui-meta m-0 text-[11px] uppercase tracking-wider text-[var(--ui-fg-2)]">
                          {p.scheda_id ? 'Aggiornamento' : 'Scheda nuova'} · {NOME_FONTE[p.fonte_tipo]}
                          {p.fonte_modificata_il && ` · ${formattaData(p.fonte_modificata_il.slice(0, 10))}`}
                        </p>
                        <h3 className="ui-kn-title mt-1">
                          {scheda?.titolo || comeTesto(p.proposta.titolo) || 'Senza titolo'}
                        </h3>
                        <p className="m-0 mt-1 text-sm text-[var(--ui-fg-2)]">
                          Fonte:{' '}
                          {p.fonte_url && /^https:\/\//.test(p.fonte_url) ? (
                            <a href={p.fonte_url} target="_blank" rel="noopener noreferrer" className="underline">
                              {p.fonte_titolo || p.fonte_url}
                            </a>
                          ) : (
                            p.fonte_titolo || p.fonte_rif
                          )}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <button
                          type="button"
                          className="ui-btn ui-btn-sm ui-btn-ghost"
                          onClick={() => decidi(p, false)}
                          disabled={inDecisione === p.id}
                        >
                          <X size={14} aria-hidden="true" />
                          Scarta
                        </button>
                        <button
                          type="button"
                          className="ui-btn ui-btn-sm ui-btn-primary"
                          onClick={() => decidi(p, true)}
                          disabled={inDecisione === p.id}
                        >
                          <Check size={14} aria-hidden="true" />
                          {p.scheda_id ? 'Accetta' : 'Crea la scheda'}
                        </button>
                      </div>
                    </header>

                    {p.motivo && <p className="ui-kn-motivo">{p.motivo}</p>}

                    <div className="flex flex-col gap-3">
                      {campi.map(({ campo, etichetta }) => {
                        const prima = scheda ? comeTesto(scheda[campo]) : ''
                        const dopo = comeTesto(p.proposta[campo])
                        if (scheda && prima === dopo) return null
                        return (
                          <div key={campo}>
                            <p className="ui-meta m-0 mb-1 text-[11px] uppercase tracking-wider text-[var(--ui-fg-2)]">
                              {etichetta}
                            </p>
                            <div className={scheda ? 'ui-kn-diff' : 'ui-kn-diff is-nuova'}>
                              {scheda && (
                                <div className="prima">
                                  <span className="lbl">Ora</span>
                                  {prima || '—'}
                                </div>
                              )}
                              <div className="dopo">
                                <span className="lbl">{scheda ? 'Proposta' : 'Nuova'}</span>
                                {dopo || '—'}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                      {scheda && 'contenuto' in p.proposta && scheda.schema_svg && (
                        <p className="ui-meta m-0 text-[12px] text-[var(--ui-meta-honey)]">
                          La scheda ha uno schema disegnato: se accetti, verifica che sia ancora corretto.
                        </p>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      )}

      {errore && (
        <p className="ui-card mb-5 text-[var(--ui-danger-text)]" role="alert">
          Non sono riuscito a caricare la knowledge: {errore}
        </p>
      )}

      {schede.length === 0 && !errore ? (
        <div className="ui-card">
          <p className="m-0 text-[var(--ui-fg-2)]">
            Nessuna scheda visibile. La knowledge è riservata agli account @hrm.group con email
            confermata; se il tuo account lo è, i contenuti non sono ancora stati caricati.
          </p>
        </div>
      ) : (
        <>
          <div className="ui-toolbar mb-4" role="toolbar" aria-label="Filtri della knowledge">
            <label className="ui-pill-field">
              <Search size={15} className="text-[var(--ui-fg-2)]" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cerca, per esempio: manca un giorno"
                aria-label="Cerca nella knowledge"
                className="!w-[280px]"
              />
            </label>
            <label className="ui-pill-field">
              <span>Strumento</span>
              <select value={strumento} onChange={(e) => setStrumento(e.target.value)}>
                <option value="">Tutti</option>
                {valori((s) => s.strumenti).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="ui-pill-field">
              <span>Stato</span>
              <select value={stato} onChange={(e) => setStato(e.target.value)}>
                <option value="">Tutti</option>
                {valori((s) => [s.stato]).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="ui-pill-field">
              <span>Ordina</span>
              <select value={ordine} onChange={(e) => setOrdine(e.target.value as Ordine)}>
                <option value="recenti">Più recenti</option>
                <option value="vecchi">Meno recenti</option>
                <option value="nome">Nome</option>
              </select>
            </label>
            {filtriAttivi && (
              <button type="button" className="ui-link-arrow" onClick={azzera}>
                Azzera filtri
              </button>
            )}
          </div>

          <div className="ui-chg-stati mb-4" role="group" aria-label="Tipo di scheda">
            {[{ value: '', label: 'Tutto' }, ...TIPI].map((t) => {
              const n = filtrate.filter((s) => !t.value || s.tipo === t.value).length
              if (t.value && n === 0 && tipo !== t.value) return null
              return (
                <button
                  key={t.label}
                  type="button"
                  className="ui-chg-stato"
                  aria-pressed={tipo === t.value}
                  onClick={() => setTipo(t.value)}
                >
                  <span>{t.label}</span>
                  <span className="num">{n}</span>
                </button>
              )
            })}
          </div>

          <p className="ui-meta mb-3 text-[12px] text-[var(--ui-fg-2)]" aria-live="polite">
            {risultati.length === 1 ? '1 risultato' : `${risultati.length} risultati`}
          </p>

          <div className="flex flex-col gap-3">
            {risultati.map((s) => {
              const aperta = aperte.includes(s.id)
              return (
                <article key={s.id} className="ui-kn-card">
                  <button
                    type="button"
                    className="ui-kn-head"
                    aria-expanded={aperta}
                    onClick={() => alterna(s.id)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="ui-kn-title">{s.titolo}</span>
                      {s.sintesi && <span className="ui-kn-sintesi">{s.sintesi}</span>}
                      <span className="ui-kn-meta">
                        <span className="ui-status">
                          <span className="ui-dot" data-tone={tonoStato(s.stato)} aria-hidden="true" />
                          {s.stato}
                        </span>
                        <span>{s.tipo}</span>
                        <span>{formattaData(s.aggiornato_il)}</span>
                        {s.strumenti.map((t) => (
                          <span key={t} className="ui-chip ui-chip-sm">
                            {t}
                          </span>
                        ))}
                      </span>
                    </span>
                    <ChevronDown
                      size={20}
                      aria-hidden="true"
                      className={`mt-1 shrink-0 text-[var(--ui-fg-2)] transition-transform ${aperta ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {aperta && (
                    <div className="ui-kn-body">
                      {s.schema_svg && (
                        <div
                          className="ui-kn-schema"
                          tabIndex={0}
                          role="group"
                          aria-label={`Schema: ${s.titolo}`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={svgToSrc(s.schema_svg)}
                            alt={`Schema: ${s.titolo}. I passaggi sono descritti nel testo.`}
                          />
                        </div>
                      )}

                      <div className="ui-markdown max-w-3xl">
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          components={{
                            a: ({ href, children }) => (
                              <a href={href} target="_blank" rel="noopener noreferrer">
                                {children}
                              </a>
                            ),
                          }}
                        >
                          {s.contenuto}
                        </ReactMarkdown>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                        {s.url && /^https:\/\//.test(s.url) && (
                          <a
                            href={s.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ui-link-arrow"
                          >
                            Apri l&apos;originale <ExternalLink size={14} aria-hidden="true" />
                          </a>
                        )}
                        <span className="ui-meta text-[12px] text-[var(--ui-fg-2)]">
                          Referente: {s.referente || 'Da definire'}
                          {s.fonte && <> · Fonte: {s.fonte}</>}
                        </span>
                      </div>
                    </div>
                  )}
                </article>
              )
            })}

            {risultati.length === 0 && (
              <p className="ui-empty">Nessun risultato. Prova con meno parole o togli un filtro.</p>
            )}
          </div>
        </>
      )}
    </AppPage>
  )
}
