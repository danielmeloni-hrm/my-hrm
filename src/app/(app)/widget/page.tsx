'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, Bot, CalendarClock, Gauge, House, LayoutGrid, Link2 } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import AppPage from '@/components/ui/AppPage'
import JobMonitorWidget from '@/components/widget/JobMonitorWidget'
import StatoSistemaWidget from '@/components/widget/StatoSistemaWidget'
import LinkRapidiWidget from '@/components/widget/LinkRapidiWidget'
import BloccoEsterno from '@/components/widget/BloccoEsterno'
import NuovoBloccoAi from '@/components/widget/NuovoBloccoAi'
import type { InfoBlocco } from '@/lib/blocchi'
import { WIDGET_COMPONENTS } from '@/components/home/widgets'
import { WIDGET_BY_ID, normalizeLayout, type HomeWidgetId, type HomeWidgetLayoutItem } from '@/lib/home-widgets'
import { toast } from '@/lib/toast'

/**
 * Widget e monitoraggio: strumenti operativi in un posto solo. Ogni widget
 * si può mettere anche in Home (stesso catalogo delle card della Home).
 * Per aggiungerne uno nuovo: docs/widget.md.
 */

const supabase = createClient()

export default function WidgetPage() {
  const [layout, setLayout] = useState<HomeWidgetLayoutItem[] | null>(null)

  const caricaLayout = useCallback(async () => {
    try {
      const res = await fetch('/api/settings/home', { cache: 'no-store' })
      const json = await res.json().catch(() => null)
      setLayout(json?.ok ? normalizeLayout(json.home_widgets) : [])
    } catch {
      setLayout([])
    }
  }, [])

  useEffect(() => {
    void caricaLayout()
  }, [caricaLayout])

  const inHome = (id: HomeWidgetId) => !!layout?.some((i) => i.id === id)
  const bloccoInHome = (nome: string) =>
    !!layout?.some((i) => i.id === 'blocco_esterno' && i.bloccoConfig?.nome === nome)

  const salvaHome = async (nuovo: HomeWidgetLayoutItem[], fatto: string) => {
    const res = await fetch('/api/settings/home', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ home_widgets: nuovo }),
    })
    const json = await res.json().catch(() => null)
    if (!res.ok || !json?.ok) {
      toast(`Non riesco ad aggiornare la Home: ${json?.message ?? res.status}`, 'error')
      return
    }
    setLayout(normalizeLayout(json.home_widgets))
    toast(fatto)
  }

  const cambiaHome = async (id: HomeWidgetId) => {
    if (!layout) return
    const widget = WIDGET_BY_ID.get(id)
    if (!widget) return
    const presente = inHome(id)
    const nuovo = presente
      ? layout.filter((i) => i.id !== id)
      : [...layout, { key: id, id, larghezza: widget.larghezzaDefault, altezza: widget.altezzaDefault }]
    await salvaHome(nuovo, presente ? `"${widget.titolo}" tolto dalla Home.` : `"${widget.titolo}" aggiunto alla Home.`)
  }

  const cambiaHomeBlocco = async (b: InfoBlocco) => {
    if (!layout) return
    const widget = WIDGET_BY_ID.get('blocco_esterno')
    if (!widget) return
    const presente = bloccoInHome(b.nome)
    const nuovo: HomeWidgetLayoutItem[] = presente
      ? layout.filter((i) => !(i.id === 'blocco_esterno' && i.bloccoConfig?.nome === b.nome))
      : [
          ...layout,
          {
            key: `blocco-${b.nome}`,
            id: 'blocco_esterno',
            larghezza: widget.larghezzaDefault,
            altezza: widget.altezzaDefault,
            bloccoConfig: { nome: b.nome, titolo: b.titolo },
          },
        ]
    await salvaHome(nuovo, presente ? `"${b.titolo}" tolto dalla Home.` : `"${b.titolo}" aggiunto alla Home.`)
  }

  // Blocchi generati da un'altra AI (docs/blocchi-ai.md).
  const [blocchi, setBlocchi] = useState<InfoBlocco[] | null>(null)
  const [blocchiManca, setBlocchiManca] = useState(false)
  useEffect(() => {
    let attivo = true
    const leggi = async () => {
      try {
        const res = await fetch('/api/blocchi', { cache: 'no-store' })
        const json = await res.json().catch(() => null)
        if (!attivo) return
        setBlocchiManca(!!json?.tabellaMancante)
        setBlocchi(json?.ok ? ((json.blocchi ?? []) as InfoBlocco[]) : [])
      } catch {
        if (attivo) setBlocchi([])
      }
    }
    void leggi()
    // I blocchi nuovi caricati dall'AI compaiono senza ricaricare la pagina.
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void leggi()
    }, 5 * 60_000)
    return () => {
      attivo = false
      clearInterval(t)
    }
  }, [])

  return (
    <AppPage
      title="Widget"
      subtitle="Strumenti operativi e monitoraggio: job di manutenzione, stato del sistema, scadenze e link."
      icon={<LayoutGrid size={22} />}
      maxWidth="full"
      actions={<NuovoBloccoAi esistenti={blocchi ?? []} />}
    >
      <div className="ui-wg-grid">
        <Scheda
          id="monitor_job"
          inHome={inHome('monitor_job')}
          pronto={layout !== null}
          onHome={(x) => void cambiaHome(x)}
          icona={<Activity size={16} />}
          titolo="Job di manutenzione"
          descrizione="Esito, storico e allarme se un job non gira. Segui un job con la stella per ricevere gli avvisi."
          largo
        >
          <JobMonitorWidget />
        </Scheda>

        <Scheda id="stato_sistema" inHome={inHome('stato_sistema')} pronto={layout !== null} onHome={(x) => void cambiaHome(x)} icona={<Gauge size={16} />} titolo="Stato del sistema" descrizione="Login e database di Supabase visti dal sito.">
          <StatoSistemaWidget />
        </Scheda>

        <Scheda
          id="prossime_scadenze"
          inHome={inHome('prossime_scadenze')}
          pronto={layout !== null}
          onHome={(x) => void cambiaHome(x)}
          icona={<CalendarClock size={16} />}
          titolo="Prossime scadenze"
          descrizione="Rilasci in collaudo e produzione dei prossimi 14 giorni."
        >
          <Scadenze />
        </Scheda>

        <Scheda id="link_rapidi" inHome={inHome('link_rapidi')} pronto={layout !== null} onHome={(x) => void cambiaHome(x)} icona={<Link2 size={16} />} titolo="Link e dashboard" descrizione="Link esterni del tuo menu e dashboard dei clienti.">
          <LinkRapidiWidget />
        </Scheda>
      </div>

      <h2 className="ui-wg-sez">Blocchi dall&apos;AI</h2>
      {blocchi === null ? (
        <p className="ui-meta text-[var(--ui-fg-2)]">Caricamento dei blocchi…</p>
      ) : blocchiManca ? (
        <p className="ui-empty">
          Per ricevere i blocchi esegui <code>supabase/blocchi_widget.sql</code> nel SQL Editor di Supabase.
        </p>
      ) : blocchi.length === 0 ? (
        <p className="ui-empty">
          Nessun blocco caricato. L&apos;AI li invia a <code>/api/blocchi/&lt;nome&gt;</code>: le istruzioni sono in{' '}
          <code>docs/blocchi-ai.md</code>.
        </p>
      ) : (
        <div className="ui-wg-grid">
          {blocchi.map((b) => (
            <section key={b.nome} className="ui-card ui-wg-card" aria-labelledby={`bl-${b.nome}`}>
              <header className="ui-wg-h">
                <span className="ui-tr-icon" aria-hidden="true">
                  <Bot size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 id={`bl-${b.nome}`} className="ui-tr-title">
                    {b.titolo}
                  </h2>
                  {b.descrizione && <p className="m-0 text-[12px] text-[var(--ui-fg-2)]">{b.descrizione}</p>}
                </div>
                <button
                  type="button"
                  className={`ui-btn ui-btn-sm ${bloccoInHome(b.nome) ? 'ui-btn-ink' : 'ui-btn-ghost'}`}
                  aria-pressed={bloccoInHome(b.nome)}
                  disabled={layout === null}
                  onClick={() => void cambiaHomeBlocco(b)}
                  title={bloccoInHome(b.nome) ? 'Togli dalla Home' : 'Mostra anche in Home'}
                >
                  <House size={14} aria-hidden="true" />
                  {bloccoInHome(b.nome) ? 'In Home' : 'Metti in Home'}
                </button>
              </header>
              <BloccoEsterno nome={b.nome} />
            </section>
          ))}
        </div>
      )}


      <p className="mt-4 text-[12px] text-[var(--ui-fg-2)]">
        Nuovi widget: i blocchi generati da un&apos;altra AI seguono <code>docs/blocchi-ai.md</code>; i widget scritti nel
        codice di MyHRM seguono <code>docs/widget.md</code>.
      </p>
    </AppPage>
  )
}

type PropsScheda = {
  id: HomeWidgetId
  icona: React.ReactNode
  titolo: string
  descrizione: string
  largo?: boolean
  inHome: boolean
  pronto: boolean
  onHome: (id: HomeWidgetId) => void
  children: React.ReactNode
}

function Scheda({ id, icona, titolo, descrizione, largo, inHome, pronto, onHome, children }: PropsScheda) {
  return (
    <section className="ui-card ui-wg-card" data-largo={largo || undefined} aria-labelledby={`wg-${id}`}>
      <header className="ui-wg-h">
        <span className="ui-tr-icon" aria-hidden="true">
          {icona}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`wg-${id}`} className="ui-tr-title">
            {titolo}
          </h2>
          <p className="m-0 text-[12px] text-[var(--ui-fg-2)]">{descrizione}</p>
        </div>
        <button
          type="button"
          className={`ui-btn ui-btn-sm ${inHome ? 'ui-btn-ink' : 'ui-btn-ghost'}`}
          aria-pressed={inHome}
          disabled={!pronto}
          onClick={() => onHome(id)}
          title={inHome ? 'Togli dalla Home' : 'Mostra anche in Home'}
        >
          <House size={14} aria-hidden="true" />
          {inHome ? 'In Home' : 'Metti in Home'}
        </button>
      </header>
      {children}
    </section>
  )
}

/** Scadenze dei rilasci: stessa card della Home, con solo i ticket che hanno date di rilascio. */
function Scadenze() {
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
