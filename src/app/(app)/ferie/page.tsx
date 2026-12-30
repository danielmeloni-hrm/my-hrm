'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { useRealtimeTable } from '@/hooks/useRealtimeTable'
import AppPage from '@/components/ui/AppPage'
import { StatusDot } from '@/components/ui/StatusPill'
import { confirmDialog } from '@/lib/dialogs'
import { toast } from '@/lib/toast'
import {
  ORARI_PREDEFINITI,
  ORDINE_TIPI,
  STATI_ASSENZA,
  TIPI_ASSENZA,
  dataLocale,
  formatQuantita,
  giorniLavorativi,
  isFestivo,
  isWeekend,
  isoGiorno,
  oraBreve,
  oreRichiesta,
  quantita,
  simbolo,
  totaliAnnui,
  type RichiestaAssenza,
  type StatoAssenza,
  type TipoAssenza,
} from '@/lib/assenze'

type Profilo = { id: string; nome: string | null; nome_completo: string | null; ruolo: string | null }
type Vista = 'elenco' | 'calendario' | 'riepilogo'

const MESI = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
]
const GIORNI_BREVI = ['D', 'L', 'M', 'M', 'G', 'V', 'S']
const VISTA_KEY = 'myhrm-ferie-vista'

const nomeProfilo = (p?: Profilo | null) => p?.nome_completo || p?.nome || 'Senza nome'

function dataBreve(iso: string) {
  return dataLocale(iso).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function periodo(r: RichiestaAssenza) {
  return r.data_inizio === r.data_fine
    ? dataBreve(r.data_inizio)
    : `${dataBreve(r.data_inizio)} → ${dataBreve(r.data_fine)}`
}

function tabellaMancante(error: { code?: string; message?: string } | null) {
  return (
    !!error &&
    (error.code === '42P01' ||
      error.code === 'PGRST205' ||
      /richieste_assenza/.test(error.message ?? ''))
  )
}

const TONO_STATO: Record<StatoAssenza, { tone: 'work' | 'ok' | 'danger'; hollow: boolean }> = {
  in_attesa: { tone: 'work', hollow: true },
  approvata: { tone: 'ok', hollow: false },
  rifiutata: { tone: 'danger', hollow: false },
}

function PillStato({ stato }: { stato: StatoAssenza }) {
  return (
    <span className="ui-status">
      <StatusDot tone={TONO_STATO[stato].tone} hollow={TONO_STATO[stato].hollow} />
      {STATI_ASSENZA[stato]}
    </span>
  )
}

function PillTipo({ r }: { r: RichiestaAssenza }) {
  return (
    <span className="ui-status">
      <StatusDot tone={TIPI_ASSENZA[r.tipo].tono} />
      <span className="font-mono text-[12px]">{simbolo(r)}</span>
      <span>{TIPI_ASSENZA[r.tipo].nome}</span>
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* Modulo nuova / modifica richiesta                                    */
/* ------------------------------------------------------------------ */

type Bozza = {
  id?: string
  profilo_id: string
  tipo: TipoAssenza
  data_inizio: string
  data_fine: string
  ora_inizio: string
  ora_fine: string
  ore: string
  note: string
  approva: boolean
}

function ModuloRichiesta({
  bozza,
  profili,
  isAdmin,
  onAnnulla,
  onSalva,
}: {
  bozza: Bozza | null
  profili: Profilo[]
  isAdmin: boolean
  onAnnulla: () => void
  onSalva: (b: Bozza) => Promise<string | null>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [b, setB] = useState<Bozza | null>(bozza)
  const [errore, setErrore] = useState('')
  const [invio, setInvio] = useState(false)

  useEffect(() => {
    setB(bozza)
    setErrore('')
    const d = ref.current
    if (!d) return
    if (bozza && !d.open) d.showModal()
    if (!bozza && d.open) d.close()
  }, [bozza])

  if (!b) return <dialog ref={ref} className="ui-dialog" aria-label="Richiesta" />

  const aOre = b.tipo === 'PM' || b.tipo === 'PP'
  const set = (patch: Partial<Bozza>) => {
    setB((prev) => (prev ? { ...prev, ...patch } : prev))
    setErrore('')
  }

  const invia = async (e: React.FormEvent) => {
    e.preventDefault()
    const mancano: string[] = []
    if (!b.profilo_id) mancano.push('la persona')
    if (!b.data_inizio) mancano.push('la data di inizio')
    if (!b.data_fine) mancano.push('la data di fine')
    if (mancano.length) {
      setErrore(`${mancano.length > 1 ? 'Mancano' : 'Manca'} ${mancano.join(' e ')}.`)
      return
    }
    if (b.data_fine < b.data_inizio) {
      setErrore('La data di fine viene prima della data di inizio.')
      return
    }
    if (aOre && b.ora_inizio && b.ora_fine && b.ora_fine <= b.ora_inizio) {
      setErrore('L’ora di fine deve venire dopo l’ora di inizio.')
      return
    }
    if (giorniLavorativi(b.data_inizio, b.data_fine).length === 0) {
      setErrore('Il periodo scelto non contiene giorni lavorativi.')
      return
    }

    setInvio(true)
    const messaggio = await onSalva(b)
    setInvio(false)
    if (messaggio) setErrore(messaggio)
  }

  return (
    <dialog
      ref={ref}
      className="ui-dialog"
      aria-labelledby="ferie-modulo-titolo"
      onCancel={(e) => {
        e.preventDefault()
        onAnnulla()
      }}
    >
      <form className="ui-modal" onSubmit={invia} noValidate>
        <h2 id="ferie-modulo-titolo">{b.id ? 'Modifica la richiesta' : 'Nuova richiesta'}</h2>

        <div className="ui-field-row">
          <div className="ui-field">
            <label htmlFor="f-persona">
              Persona <span className="req" aria-hidden="true">*</span>
            </label>
            <select
              id="f-persona"
              required
              aria-required="true"
              value={b.profilo_id}
              disabled={!isAdmin}
              onChange={(e) => set({ profilo_id: e.target.value })}
            >
              <option value="">Scegli…</option>
              {profili.map((p) => (
                <option key={p.id} value={p.id}>
                  {nomeProfilo(p)}
                </option>
              ))}
            </select>
          </div>
          <div className="ui-field">
            <label htmlFor="f-tipo">Tipo</label>
            <select
              id="f-tipo"
              value={b.tipo}
              onChange={(e) => {
                const tipo = e.target.value as TipoAssenza
                const orari = ORARI_PREDEFINITI[tipo]
                set({
                  tipo,
                  ora_inizio: orari && !b.ora_inizio ? orari[0] : b.ora_inizio,
                  ora_fine: orari && !b.ora_fine ? orari[1] : b.ora_fine,
                })
              }}
            >
              {ORDINE_TIPI.map((t) => (
                <option key={t} value={t}>
                  {TIPI_ASSENZA[t].nome}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="ui-field-row">
          <div className="ui-field">
            <label htmlFor="f-dal">
              Dal <span className="req" aria-hidden="true">*</span>
            </label>
            <input
              id="f-dal"
              type="date"
              required
              aria-required="true"
              value={b.data_inizio}
              onChange={(e) =>
                set({
                  data_inizio: e.target.value,
                  data_fine: !b.data_fine || b.data_fine < e.target.value ? e.target.value : b.data_fine,
                })
              }
            />
          </div>
          <div className="ui-field">
            <label htmlFor="f-al">
              Al <span className="req" aria-hidden="true">*</span>
            </label>
            <input
              id="f-al"
              type="date"
              required
              aria-required="true"
              aria-describedby="f-al-hint"
              value={b.data_fine}
              min={b.data_inizio || undefined}
              onChange={(e) => set({ data_fine: e.target.value })}
            />
            <span className="hint" id="f-al-hint">
              Per un giorno solo, uguale a “Dal”
            </span>
          </div>
        </div>

        {aOre && (
          <div className="ui-field-row">
            <div className="ui-field">
              <label htmlFor="f-ora-da">Dalle</label>
              <input id="f-ora-da" type="time" value={b.ora_inizio} onChange={(e) => set({ ora_inizio: e.target.value })} />
            </div>
            <div className="ui-field">
              <label htmlFor="f-ora-a">Alle</label>
              <input id="f-ora-a" type="time" value={b.ora_fine} onChange={(e) => set({ ora_fine: e.target.value })} />
            </div>
            <div className="ui-field">
              <label htmlFor="f-ore">Ore</label>
              <input
                id="f-ore"
                type="number"
                min={0.5}
                max={12}
                step={0.5}
                inputMode="decimal"
                aria-describedby="f-ore-hint"
                value={b.ore}
                onChange={(e) => set({ ore: e.target.value })}
              />
              <span className="hint" id="f-ore-hint">
                Vuoto: calcolate dagli orari
              </span>
            </div>
          </div>
        )}

        <div className="ui-field">
          <label htmlFor="f-note">Note</label>
          <textarea id="f-note" maxLength={500} value={b.note} onChange={(e) => set({ note: e.target.value })} />
        </div>

        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[15px]">
          <input
            type="checkbox"
            className="h-[18px] w-[18px] accent-[var(--ui-link)]"
            checked={b.approva}
            onChange={(e) => set({ approva: e.target.checked })}
          />
          Approva subito
        </label>

        <p className="ui-error" role="alert">
          {errore}
        </p>

        <div className="ui-modal-actions">
          <button type="button" className="ui-btn ui-btn-ghost" onClick={onAnnulla}>
            Annulla
          </button>
          <button type="submit" className="ui-btn ui-btn-primary" disabled={invio}>
            {invio ? 'Salvataggio…' : b.id ? 'Salva modifiche' : 'Invia richiesta'}
            <span className="arr" aria-hidden="true">
              →
            </span>
          </button>
        </div>
      </form>
    </dialog>
  )
}

/* ------------------------------------------------------------------ */
/* Pagina                                                               */
/* ------------------------------------------------------------------ */

export default function FeriePage() {
  const supabase = useMemo(() => createClient(), [])
  const oggi = new Date()

  const [userId, setUserId] = useState<string | null>(null)
  const [profili, setProfili] = useState<Profilo[]>([])
  const [richieste, setRichieste] = useState<RichiestaAssenza[]>([])
  const [loading, setLoading] = useState(true)
  const [errore, setErrore] = useState<string | null>(null)
  const [manca, setManca] = useState(false)
  const [syncedAt, setSyncedAt] = useState<Date | null>(null)

  const [vista, setVista] = useState<Vista>('elenco')
  const [anno, setAnno] = useState(oggi.getFullYear())
  const [mese, setMese] = useState(oggi.getMonth())
  const [filtroPersona, setFiltroPersona] = useState('')
  const [filtroTipo, setFiltroTipo] = useState('')
  const [filtroStato, setFiltroStato] = useState('')
  const [soloConAssenze, setSoloConAssenze] = useState(true)
  const [bozza, setBozza] = useState<Bozza | null>(null)

  useEffect(() => {
    try {
      const v = localStorage.getItem(VISTA_KEY)
      if (v === 'elenco' || v === 'calendario' || v === 'riepilogo') setVista(v)
    } catch {
      // vista predefinita
    }
  }, [])

  const cambiaVista = (v: Vista) => {
    setVista(v)
    try {
      localStorage.setItem(VISTA_KEY, v)
    } catch {
      // ignorato
    }
  }

  const profiloPerId = useMemo(() => new Map(profili.map((p) => [p.id, p])), [profili])
  const io = userId ? profiloPerId.get(userId) : undefined
  const isAdmin = (io?.ruolo ?? '').toUpperCase() === 'HR_ADMIN'

  const carica = useCallback(async () => {
    setErrore(null)

    const { data, error } = await supabase
      .from('richieste_assenza')
      .select('*')
      .lte('data_inizio', `${anno}-12-31`)
      .gte('data_fine', `${anno}-01-01`)
      .order('data_inizio', { ascending: false })

    if (error) {
      if (tabellaMancante(error)) {
        setManca(true)
      } else {
        console.error('Errore richieste_assenza:', { message: error.message, code: error.code })
        setErrore('Non riesco a caricare le richieste.')
      }
      setRichieste([])
      return
    }

    setManca(false)
    setRichieste((data ?? []) as RichiestaAssenza[])
    setSyncedAt(new Date())
  }, [supabase, anno])

  useEffect(() => {
    let attivo = true

    async function init() {
      setLoading(true)
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!attivo) return
      setUserId(user?.id ?? null)

      const { data, error } = await supabase
        .from('profili')
        .select('id, nome, nome_completo, ruolo')
        .order('nome', { ascending: true })

      if (!attivo) return
      if (error) console.error('Errore profili:', error.message)
      setProfili((data ?? []) as Profilo[])
      setLoading(false)
    }

    init()
    return () => {
      attivo = false
    }
  }, [supabase])

  useEffect(() => {
    carica()
  }, [carica])

  /*
   * Realtime: approvazioni, rifiuti, nuove richieste ed eliminazioni fatte da
   * chiunque arrivano subito in elenco, calendario e riepilogo, senza
   * ricaricare. Si applica la riga ricevuta; si ricarica tutto solo se
   * l'evento non contiene la riga completa.
   */
  useRealtimeTable({
    supabase,
    table: 'richieste_assenza',
    enabled: !manca,
    onChange: (payload) => {
      const inAnno = (r: Partial<RichiestaAssenza>) =>
        !!r.data_inizio && !!r.data_fine && r.data_inizio <= `${anno}-12-31` && r.data_fine >= `${anno}-01-01`

      if (payload.eventType === 'DELETE') {
        const id = (payload.old as Partial<RichiestaAssenza>)?.id
        if (id) setRichieste((prev) => prev.filter((r) => r.id !== id))
        else carica()
        return
      }

      const riga = payload.new as RichiestaAssenza
      if (!riga?.id || !riga.data_inizio) {
        carica()
        return
      }

      setRichieste((prev) => {
        const senza = prev.filter((r) => r.id !== riga.id)
        if (!inAnno(riga)) return senza
        return [riga, ...senza].sort((a, b) => b.data_inizio.localeCompare(a.data_inizio))
      })
      setSyncedAt(new Date())
    },
  })

  /* ---------------- azioni ---------------- */

  const nuova = (profiloId?: string, giorno?: string) => {
    const g = giorno ?? isoGiorno(new Date())
    setBozza({
      profilo_id: profiloId ?? userId ?? '',
      tipo: 'F',
      data_inizio: g,
      data_fine: g,
      ora_inizio: '',
      ora_fine: '',
      ore: '',
      note: '',
      approva: false,
    })
  }

  const modifica = (r: RichiestaAssenza) =>
    setBozza({
      id: r.id,
      profilo_id: r.profilo_id,
      tipo: r.tipo,
      data_inizio: r.data_inizio,
      data_fine: r.data_fine,
      ora_inizio: oraBreve(r.ora_inizio),
      ora_fine: oraBreve(r.ora_fine),
      ore: r.ore != null ? String(r.ore) : '',
      note: r.note ?? '',
      approva: r.stato === 'approvata',
    })

  const salva = async (b: Bozza): Promise<string | null> => {
    const aOre = b.tipo === 'PM' || b.tipo === 'PP'
    const ore = aOre && b.ore ? Number(String(b.ore).replace(',', '.')) : null
    const riga = {
      profilo_id: b.profilo_id,
      tipo: b.tipo,
      data_inizio: b.data_inizio,
      data_fine: b.data_fine,
      ora_inizio: aOre && b.ora_inizio ? b.ora_inizio : null,
      ora_fine: aOre && b.ora_fine ? b.ora_fine : null,
      ore: ore != null && Number.isFinite(ore) ? ore : null,
      note: b.note.trim() || null,
      stato: b.approva ? 'approvata' : 'in_attesa',
    }

    const { error } = b.id
      ? await supabase.from('richieste_assenza').update(riga).eq('id', b.id)
      : await supabase.from('richieste_assenza').insert(riga)

    if (error) {
      console.error('Errore salvataggio richiesta:', { message: error.message, code: error.code })
      if (tabellaMancante(error)) return 'Manca la tabella nel database: esegui supabase/permessi_ferie.sql.'
      if (error.code === '42501') return 'Non hai i permessi per salvare questa richiesta.'
      if (error.code === '23505') return 'Esiste già una richiesta uguale per questa persona, con le stesse date e gli stessi orari.'
      return 'Non è stato possibile salvare la richiesta. Riprova.'
    }

    setBozza(null)
    toast(b.id ? 'Modifiche salvate.' : 'Richiesta inviata.')
    await carica()
    return null
  }

  const cambiaStato = async (r: RichiestaAssenza, stato: StatoAssenza) => {
    const { data, error } = await supabase
      .from('richieste_assenza')
      .update({ stato })
      .eq('id', r.id)
      .select('id')

    if (error) {
      console.error('Errore cambio stato:', { message: error.message, code: error.code })
      // Regole vecchie nel database: l'approvazione era riservata agli HR_ADMIN.
      if (/amministratore/i.test(error.message)) {
        toast(
          'Il database permette ancora di approvare solo agli HR_ADMIN: esegui supabase/permessi_ferie_approvazione.sql su Supabase.',
          'error'
        )
      } else {
        toast(`Non è stato possibile aggiornare la richiesta: ${error.message}`, 'error')
      }
      return
    }

    // Nessuna riga aggiornata: la RLS non permette la modifica (regole vecchie).
    if (!data || data.length === 0) {
      toast(
        'Il database non ti permette di cambiare questa richiesta: esegui supabase/permessi_ferie_approvazione.sql su Supabase.',
        'error'
      )
      return
    }
    toast(stato === 'approvata' ? 'Richiesta approvata.' : stato === 'rifiutata' ? 'Richiesta rifiutata.' : 'Richiesta rimessa in attesa.')
    await carica()
  }

  const elimina = async (r: RichiestaAssenza) => {
    const ok = await confirmDialog({
      title: 'Eliminare la richiesta?',
      message: `${nomeProfilo(profiloPerId.get(r.profilo_id))} · ${TIPI_ASSENZA[r.tipo].nome} · ${periodo(r)}.\nLa richiesta sparisce da elenco e calendario. L’operazione non si può annullare.`,
      confirmLabel: 'Elimina richiesta',
      tone: 'danger',
    })
    if (!ok) return

    const { error } = await supabase.from('richieste_assenza').delete().eq('id', r.id)
    if (error) {
      console.error('Errore eliminazione:', error.message)
      toast('Non è stato possibile eliminare la richiesta.', 'error')
      return
    }
    toast('Richiesta eliminata.')
    await carica()
  }

  const puoModificare = (r: RichiestaAssenza) => isAdmin || (r.profilo_id === userId && r.stato === 'in_attesa')

  /* ---------------- dati derivati ---------------- */

  const filtrate = useMemo(
    () =>
      richieste.filter(
        (r) =>
          (!filtroPersona || r.profilo_id === filtroPersona) &&
          (!filtroTipo || r.tipo === filtroTipo) &&
          (!filtroStato || r.stato === filtroStato)
      ),
    [richieste, filtroPersona, filtroTipo, filtroStato]
  )
  const filtriAttivi = !!(filtroPersona || filtroTipo || filtroStato)

  const totali = useMemo(() => totaliAnnui(richieste, anno), [richieste, anno])
  const mieiTotali = userId ? totali.get(userId) : undefined
  const inAttesa = richieste.filter((r) => r.stato === 'in_attesa').length

  const giorniMese = useMemo(() => {
    const n = new Date(anno, mese + 1, 0).getDate()
    return Array.from({ length: n }, (_, i) => new Date(anno, mese, i + 1))
  }, [anno, mese])

  /** Cella del calendario: persona → giorno → richieste. */
  const celle = useMemo(() => {
    const mappa = new Map<string, Map<string, RichiestaAssenza[]>>()
    const inizio = isoGiorno(giorniMese[0])
    const fine = isoGiorno(giorniMese[giorniMese.length - 1])
    for (const r of filtrate) {
      if (r.stato === 'rifiutata' || r.data_fine < inizio || r.data_inizio > fine) continue
      for (const g of giorniLavorativi(r.data_inizio, r.data_fine)) {
        if (g < inizio || g > fine) continue
        const perPersona = mappa.get(r.profilo_id) ?? new Map<string, RichiestaAssenza[]>()
        perPersona.set(g, [...(perPersona.get(g) ?? []), r])
        mappa.set(r.profilo_id, perPersona)
      }
    }
    return mappa
  }, [filtrate, giorniMese])

  const personeCalendario = useMemo(
    () =>
      profili.filter(
        (p) => (!filtroPersona || p.id === filtroPersona) && (!soloConAssenze || celle.has(p.id))
      ),
    [profili, filtroPersona, soloConAssenze, celle]
  )

  const vaiMese = (delta: number) => {
    const d = new Date(anno, mese + delta, 1)
    setAnno(d.getFullYear())
    setMese(d.getMonth())
  }

  const oggiIso = isoGiorno(oggi)

  /* ---------------- render ---------------- */

  return (
    <AppPage
      title="Permessi e ferie"
      subtitle="Richieste, calendario e riepilogo dell’anno. Chiunque può approvare o rifiutare una richiesta."
      syncedAt={syncedAt}
      actions={
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => nuova()} disabled={manca || loading}>
          Nuova richiesta
          <span className="arr" aria-hidden="true">
            →
          </span>
        </button>
      }
    >
      {manca && (
        <p className="ui-card mb-6 border-[var(--st-warn)]" role="status">
          La tabella delle richieste non esiste ancora. Esegui{' '}
          <code className="font-mono text-[13px]">supabase/permessi_ferie.sql</code> nel SQL Editor di Supabase e,
          se vuoi portare le richieste del foglio, poi{' '}
          <code className="font-mono text-[13px]">supabase/import_ferie_2026.sql</code>.
        </p>
      )}
      {errore && (
        <p className="ui-card mb-6 text-[var(--ui-danger-text)]" role="alert">
          {errore}{' '}
          <button type="button" className="ui-link-arrow !min-h-0" onClick={carica}>
            Riprova
          </button>
        </p>
      )}

      <section className="ui-kpis mb-8" aria-label={`Il tuo ${anno}`}>
        <div className="ui-card ui-kpi !cursor-default">
          <span className="ui-label">Ferie godute</span>
          <span className="num">{String(mieiTotali?.F ?? 0).replace('.', ',')}</span>
          <span className="ui-meta">giorni nel {anno}</span>
        </div>
        <div className="ui-card ui-kpi !cursor-default">
          <span className="ui-label">Permessi</span>
          <span className="num">{String((mieiTotali?.PM ?? 0) + (mieiTotali?.PP ?? 0)).replace('.', ',')}</span>
          <span className="ui-meta">ore · {String(mieiTotali?.P ?? 0)} giorni interi</span>
        </div>
        <div className="ui-card ui-kpi !cursor-default">
          <span className="ui-label">Malattia</span>
          <span className="num">{mieiTotali?.M ?? 0}</span>
          <span className="ui-meta">giorni nel {anno}</span>
        </div>
        <button type="button" className="ui-card ui-kpi is-hero" onClick={() => {
          setFiltroStato('in_attesa')
          cambiaVista('elenco')
        }}>
          <span className="ui-label">In attesa</span>
          <span className="num">{inAttesa}</span>
          <span className="ui-meta">Richieste da approvare</span>
        </button>
      </section>

      <div className="ui-toolbar mb-5" role="toolbar" aria-label="Vista e filtri">
        <div className="ui-seg" role="group" aria-label="Vista">
          {(
            [
              ['elenco', 'Elenco'],
              ['calendario', 'Calendario'],
              ['riepilogo', 'Riepilogo'],
            ] as const
          ).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={vista === v} onClick={() => cambiaVista(v)}>
              {l}
            </button>
          ))}
        </div>
        <label className="ui-pill-field">
          <span>Persona</span>
          <select value={filtroPersona} onChange={(e) => setFiltroPersona(e.target.value)}>
            <option value="">Tutte</option>
            {profili.map((p) => (
              <option key={p.id} value={p.id}>
                {nomeProfilo(p)}
              </option>
            ))}
          </select>
        </label>
        <label className="ui-pill-field">
          <span>Tipo</span>
          <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)}>
            <option value="">Tutti</option>
            {ORDINE_TIPI.map((t) => (
              <option key={t} value={t}>
                {TIPI_ASSENZA[t].nome}
              </option>
            ))}
          </select>
        </label>
        {vista === 'elenco' && (
          <label className="ui-pill-field">
            <span>Stato</span>
            <select value={filtroStato} onChange={(e) => setFiltroStato(e.target.value)}>
              <option value="">Tutti</option>
              {(Object.keys(STATI_ASSENZA) as StatoAssenza[]).map((s) => (
                <option key={s} value={s}>
                  {STATI_ASSENZA[s]}
                </option>
              ))}
            </select>
          </label>
        )}
        {vista !== 'calendario' && (
          <label className="ui-pill-field">
            <span>Anno</span>
            <select value={anno} onChange={(e) => setAnno(Number(e.target.value))}>
              {[oggi.getFullYear() - 1, oggi.getFullYear(), oggi.getFullYear() + 1].map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
        )}
        {filtriAttivi && (
          <button
            type="button"
            className="ui-link-arrow"
            onClick={() => {
              setFiltroPersona('')
              setFiltroTipo('')
              setFiltroStato('')
            }}
          >
            Azzera filtri
          </button>
        )}
        {vista === 'elenco' && (
          <span className="ui-count" aria-live="polite">
            {filtrate.length} {filtrate.length === 1 ? 'risultato' : 'risultati'} su {richieste.length}
          </span>
        )}
      </div>

      {loading ? (
        <p className="ui-meta" role="status">
          Caricamento…
        </p>
      ) : vista === 'elenco' ? (
        /* ---------------- ELENCO ---------------- */
        <section className="ui-card" aria-label="Elenco delle richieste">
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th scope="col">Persona</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Periodo</th>
                  <th scope="col">Quantità</th>
                  <th scope="col">Stato</th>
                  <th scope="col">
                    <span className="sr-only">Azioni</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtrate.length === 0 ? (
                  <tr className="empty-row">
                    <td colSpan={6}>
                      {filtriAttivi
                        ? 'Nessuna richiesta con questi filtri. Prova ad azzerarli.'
                        : `Nessuna richiesta nel ${anno}. Usa “Nuova richiesta” per inserirne una.`}
                    </td>
                  </tr>
                ) : (
                  filtrate.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <span className="font-medium">{nomeProfilo(profiloPerId.get(r.profilo_id))}</span>
                        {r.note && <span className="ui-row-meta">{r.note}</span>}
                      </td>
                      <td className="nowrap">
                        <PillTipo r={r} />
                      </td>
                      <td className="nowrap">
                        {periodo(r)}
                        {(r.ora_inizio || r.ora_fine) && (
                          <span className="ui-row-meta">
                            {oraBreve(r.ora_inizio)}–{oraBreve(r.ora_fine)}
                          </span>
                        )}
                      </td>
                      <td className="nowrap">{formatQuantita(r.tipo, quantita(r))}</td>
                      <td className="nowrap">
                        <PillStato stato={r.stato} />
                      </td>
                      <td className="nowrap text-right">
                        <div className="flex flex-wrap justify-end gap-2">
                          {r.stato === 'in_attesa' && (
                            <>
                              <button
                                type="button"
                                className="ui-btn ui-btn-ink ui-btn-sm"
                                onClick={() => cambiaStato(r, 'approvata')}
                                aria-label={`Approva la richiesta di ${nomeProfilo(profiloPerId.get(r.profilo_id))} del ${periodo(r)}`}
                              >
                                Approva
                              </button>
                              <button
                                type="button"
                                className="ui-btn ui-btn-danger ui-btn-sm"
                                onClick={() => cambiaStato(r, 'rifiutata')}
                                aria-label={`Rifiuta la richiesta di ${nomeProfilo(profiloPerId.get(r.profilo_id))} del ${periodo(r)}`}
                              >
                                Rifiuta
                              </button>
                            </>
                          )}
                          {r.stato !== 'in_attesa' && (
                            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => cambiaStato(r, 'in_attesa')}>
                              Rimetti in attesa
                            </button>
                          )}
                          {puoModificare(r) && (
                            <>
                              <button
                                type="button"
                                className="ui-btn ui-btn-ghost ui-btn-sm"
                                onClick={() => modifica(r)}
                                aria-label={`Modifica la richiesta di ${nomeProfilo(profiloPerId.get(r.profilo_id))} del ${periodo(r)}`}
                              >
                                Modifica
                              </button>
                              <button
                                type="button"
                                className="ui-btn ui-btn-danger ui-btn-sm"
                                onClick={() => elimina(r)}
                                aria-label={`Elimina la richiesta di ${nomeProfilo(profiloPerId.get(r.profilo_id))} del ${periodo(r)}`}
                              >
                                Elimina
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : vista === 'calendario' ? (
        /* ---------------- CALENDARIO ---------------- */
        <section className="ui-card flex flex-col gap-5" aria-labelledby="ferie-cal-titolo">
          <div className="flex flex-wrap items-center gap-3">
            <h2 id="ferie-cal-titolo" className="ui-card-title mr-3 first-letter:uppercase">
              {MESI[mese]} {anno}
            </h2>
            <button type="button" className="ui-icon-btn" aria-label="Mese precedente" onClick={() => vaiMese(-1)}>
              <ChevronLeft className="ui-icon" strokeWidth={1.5} aria-hidden />
            </button>
            <button
              type="button"
              className="ui-btn ui-btn-ghost ui-btn-sm"
              onClick={() => {
                setAnno(oggi.getFullYear())
                setMese(oggi.getMonth())
              }}
            >
              Oggi
            </button>
            <button type="button" className="ui-icon-btn" aria-label="Mese successivo" onClick={() => vaiMese(1)}>
              <ChevronRight className="ui-icon" strokeWidth={1.5} aria-hidden />
            </button>
            <label className="ml-auto flex min-h-[44px] cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-[18px] w-[18px] accent-[var(--ui-link)]"
                checked={soloConAssenze}
                onChange={(e) => setSoloConAssenze(e.target.checked)}
              />
              Solo persone con assenze nel mese
            </label>
          </div>

          <div className="ui-table-wrap" tabIndex={0} aria-label="Calendario delle assenze, scorre in orizzontale">
            <table className="w-full border-collapse text-[12px]" style={{ minWidth: 220 + giorniMese.length * 34 }}>
              <thead>
                <tr className="border-t border-[var(--border-strong)]">
                  <th scope="col" className="sticky left-0 z-10 bg-[var(--ui-card)] py-2 pr-3 text-left font-mono text-[11px] font-normal uppercase tracking-[0.12em] text-[var(--ui-fg-2)]">
                    Persona
                  </th>
                  {giorniMese.map((d) => {
                    const iso = isoGiorno(d)
                    const chiuso = isWeekend(d) || isFestivo(d)
                    return (
                      <th
                        key={iso}
                        scope="col"
                        className={`w-[34px] py-1 text-center font-normal ${chiuso ? 'bg-[var(--ui-sunken)] text-[var(--ui-fg-2)]' : ''}`}
                        aria-label={d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric' })}
                      >
                        <span className="block font-mono text-[11px] text-[var(--ui-fg-2)]" aria-hidden="true">
                          {GIORNI_BREVI[d.getDay()]}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`inline-block min-w-[22px] rounded-full font-semibold ${
                            iso === oggiIso ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : ''
                          }`}
                        >
                          {d.getDate()}
                        </span>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {personeCalendario.length === 0 ? (
                  <tr>
                    <td colSpan={giorniMese.length + 1} className="py-8 text-center text-[var(--ui-fg-2)]">
                      Nessuna assenza in questo mese
                      {soloConAssenze ? '. Togli “Solo persone con assenze” per vedere tutti.' : '.'}
                    </td>
                  </tr>
                ) : (
                  personeCalendario.map((p) => (
                    <tr key={p.id} className="border-t border-[var(--ui-divider)]">
                      <th scope="row" className="sticky left-0 z-10 bg-[var(--ui-card)] py-1.5 pr-3 text-left text-[13px] font-medium">
                        {nomeProfilo(p)}
                      </th>
                      {giorniMese.map((d) => {
                        const iso = isoGiorno(d)
                        const chiuso = isWeekend(d) || isFestivo(d)
                        const voci = celle.get(p.id)?.get(iso) ?? []
                        const r = voci[0]
                        const descrizione = voci
                          .map((v) => `${TIPI_ASSENZA[v.tipo].nome} ${simbolo(v)}, ${STATI_ASSENZA[v.stato].toLowerCase()}`)
                          .join('; ')

                        return (
                          <td
                            key={iso}
                            className={`h-9 p-0.5 text-center ${chiuso ? 'bg-[var(--ui-sunken)]' : ''} ${
                              iso === oggiIso ? 'outline outline-1 -outline-offset-1 outline-[var(--accent)]' : ''
                            }`}
                          >
                            {r ? (
                              <span
                                className={`flex h-full min-h-[30px] items-center justify-center rounded-[6px] font-mono text-[11px] font-medium ${
                                  r.stato === 'in_attesa' ? 'border border-dashed' : ''
                                }`}
                                style={{
                                  background: `color-mix(in srgb, var(--st-${TIPI_ASSENZA[r.tipo].tono}) ${r.stato === 'in_attesa' ? 10 : 22}%, transparent)`,
                                  borderColor: `var(--st-${TIPI_ASSENZA[r.tipo].tono})`,
                                }}
                                title={`${nomeProfilo(p)}, ${d.toLocaleDateString('it-IT')}: ${descrizione}${r.note ? ` · ${r.note}` : ''}`}
                              >
                                <span aria-hidden="true">{simbolo(r)}</span>
                                <span className="sr-only">{descrizione}</span>
                              </span>
                            ) : !chiuso && (isAdmin || p.id === userId) ? (
                              <button
                                type="button"
                                className="h-full min-h-[30px] w-full rounded-[6px] opacity-0 hover:bg-[var(--ui-sunken)] hover:opacity-100 focus-visible:opacity-100"
                                aria-label={`Nuova richiesta per ${nomeProfilo(p)} il ${d.toLocaleDateString('it-IT')}`}
                                onClick={() => nuova(p.id, iso)}
                              >
                                <span aria-hidden="true" className="text-[var(--ui-fg-2)]">+</span>
                              </button>
                            ) : null}
                          </td>
                        )
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap gap-4 text-[13px] text-[var(--ui-fg-2)]">
            {ORDINE_TIPI.map((t) => (
              <span key={t} className="inline-flex items-center gap-2">
                <StatusDot tone={TIPI_ASSENZA[t].tono} />
                <span className="font-mono">{t === 'PM' || t === 'PP' ? `${t}n` : t}</span> {TIPI_ASSENZA[t].nome}
                {TIPI_ASSENZA[t].unita === 'ore' ? ' (n ore)' : ''}
              </span>
            ))}
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-3 w-5 rounded-[3px] border border-dashed border-[var(--ui-fg-2)]" aria-hidden="true" />
              In attesa di approvazione
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-3 w-5 rounded-[3px] bg-[var(--ui-sunken)]" aria-hidden="true" />
              Weekend e festivi
            </span>
          </div>
        </section>
      ) : (
        /* ---------------- RIEPILOGO ---------------- */
        <section className="ui-card" aria-labelledby="ferie-riepilogo-titolo">
          <div className="ui-card-head">
            <h2 id="ferie-riepilogo-titolo" className="ui-card-title">
              Riepilogo {anno}
            </h2>
            <span className="ui-meta">Solo richieste approvate, giorni lavorativi</span>
          </div>
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th scope="col">Persona</th>
                  <th scope="col">Ferie (gg)</th>
                  <th scope="col">Permesso mattutino (h)</th>
                  <th scope="col">Permesso pomeridiano (h)</th>
                  <th scope="col">Permesso giornaliero (gg)</th>
                  <th scope="col">Malattia (gg)</th>
                </tr>
              </thead>
              <tbody>
                {profili
                  .filter((p) => !filtroPersona || p.id === filtroPersona)
                  .filter((p) => totali.has(p.id) || p.id === userId)
                  .map((p) => {
                    const t = totali.get(p.id)
                    const v = (n?: number) => String(Math.round((n ?? 0) * 10) / 10).replace('.', ',')
                    return (
                      <tr key={p.id}>
                        <th scope="row" className="text-left font-medium">
                          {nomeProfilo(p)}
                        </th>
                        <td>{v(t?.F)}</td>
                        <td>{v(t?.PM)}</td>
                        <td>{v(t?.PP)}</td>
                        <td>{v(t?.P)}</td>
                        <td>{v(t?.M)}</td>
                      </tr>
                    )
                  })}
                {totali.size === 0 && (
                  <tr className="empty-row">
                    <td colSpan={6}>Nessuna assenza approvata nel {anno}.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <ModuloRichiesta
        bozza={bozza}
        profili={isAdmin ? profili : profili.filter((p) => p.id === userId)}
        isAdmin={isAdmin}
        onAnnulla={() => setBozza(null)}
        onSalva={salva}
      />
    </AppPage>
  )
}
