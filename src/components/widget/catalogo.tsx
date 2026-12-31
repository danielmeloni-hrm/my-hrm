'use client'

import { useCallback, useEffect, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Activity, Bot, CalendarClock, Gauge, Link2 } from 'lucide-react'
import JobMonitorWidget from '@/components/widget/JobMonitorWidget'
import StatoSistemaWidget from '@/components/widget/StatoSistemaWidget'
import LinkRapidiWidget from '@/components/widget/LinkRapidiWidget'
import ScadenzeWidget from '@/components/widget/ScadenzeWidget'
import BloccoEsterno from '@/components/widget/BloccoEsterno'
import { WIDGET_BY_ID, normalizeLayout, type HomeWidgetId, type HomeWidgetLayoutItem } from '@/lib/home-widgets'
import type { InfoBlocco } from '@/lib/blocchi'
import { toast } from '@/lib/toast'

/**
 * Catalogo unico dei widget: quelli di MyHRM e i blocchi generati da
 * un'altra AI. Lo usano la pagina /widget, la dashboard personale e la Home.
 */

export const PREFISSO_BLOCCO = 'blocco:'

export type VoceCatalogo = {
  /** "monitor_job"… oppure "blocco:<nome>" */
  id: string
  titolo: string
  descrizione: string
  Icon: LucideIcon
  tag: string[]
  origine: 'myhrm' | 'ai'
  bloccoNome?: string
  aggiornato_il?: string
}

export const WIDGET_MYHRM: VoceCatalogo[] = [
  {
    id: 'monitor_job',
    titolo: 'Job di manutenzione',
    descrizione: "Esito dell'ultima esecuzione, storico e allarme se un job non gira.",
    Icon: Activity,
    tag: ['Monitoraggio', 'Job'],
    origine: 'myhrm',
  },
  {
    id: 'stato_sistema',
    titolo: 'Stato del sistema',
    descrizione: 'Tempi di risposta di login e database di Supabase.',
    Icon: Gauge,
    tag: ['Monitoraggio', 'Sistema'],
    origine: 'myhrm',
  },
  {
    id: 'prossime_scadenze',
    titolo: 'Prossime scadenze',
    descrizione: 'Rilasci in collaudo e produzione dei prossimi 14 giorni.',
    Icon: CalendarClock,
    tag: ['Ticket', 'Rilasci'],
    origine: 'myhrm',
  },
  {
    id: 'link_rapidi',
    titolo: 'Link e dashboard',
    descrizione: 'I tuoi link esterni e le dashboard ESS e Sika.',
    Icon: Link2,
    tag: ['Link'],
    origine: 'myhrm',
  },
]

export function voceDaBlocco(b: InfoBlocco): VoceCatalogo {
  return {
    id: `${PREFISSO_BLOCCO}${b.nome}`,
    titolo: b.titolo,
    descrizione: b.descrizione ?? 'Blocco generato dall\'AI.',
    Icon: Bot,
    tag: ['AI', ...(b.tag ?? [])],
    origine: 'ai',
    bloccoNome: b.nome,
    aggiornato_il: b.aggiornato_il,
  }
}

/**
 * Il contenuto di un widget del catalogo. `compatto` per spazi piccoli
 * (Home, anteprima, card strette). Per i blocchi dall'AI, `onInfoBlocco`
 * riceve la data di aggiornamento: chi la mostra nell'intestazione della
 * card passa anche `aggiornamentoInterno={false}`.
 */
export function RenderWidget({
  id,
  compatto = false,
  onInfoBlocco,
  aggiornamentoInterno = true,
}: {
  id: string
  compatto?: boolean
  onInfoBlocco?: (info: InfoBlocco | null) => void
  aggiornamentoInterno?: boolean
}) {
  if (id.startsWith(PREFISSO_BLOCCO)) {
    return (
      <BloccoEsterno
        nome={id.slice(PREFISSO_BLOCCO.length)}
        compatto={compatto}
        onInfo={onInfoBlocco}
        mostraAggiornamento={aggiornamentoInterno}
      />
    )
  }
  switch (id) {
    case 'monitor_job':
      return <JobMonitorWidget compatto={compatto} />
    case 'stato_sistema':
      return <StatoSistemaWidget />
    case 'prossime_scadenze':
      return <ScadenzeWidget />
    case 'link_rapidi':
      return <LinkRapidiWidget />
    default:
      return <p className="ui-empty m-0 !p-4">Widget non più disponibile.</p>
  }
}

/** Widget di MyHRM + blocchi dell'AI, con rilettura dei blocchi ogni 5 minuti. */
export function useCatalogoWidget() {
  const [blocchi, setBlocchi] = useState<InfoBlocco[] | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [tabellaMancante, setTabellaMancante] = useState(false)

  const leggi = useCallback(async () => {
    try {
      const res = await fetch('/api/blocchi', { cache: 'no-store' })
      const json = await res.json().catch(() => null)
      setTabellaMancante(!!json?.tabellaMancante)
      setErrore(
        json?.ok
          ? null
          : res.status === 401
            ? 'Sessione scaduta: rientra in MyHRM.'
            : res.status === 403
              ? 'I blocchi dall\'AI sono visibili solo agli account HRM con email confermata.'
              : `Non riesco a leggere i blocchi dall'AI (${json?.message ?? `errore ${res.status}`}).`
      )
      setBlocchi(json?.ok ? ((json.blocchi ?? []) as InfoBlocco[]) : [])
    } catch {
      setErrore('Impossibile raggiungere il server.')
      setBlocchi([])
    }
  }, [])

  useEffect(() => {
    void leggi()
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void leggi()
    }, 5 * 60_000)
    return () => clearInterval(t)
  }, [leggi])

  const voci: VoceCatalogo[] = [...WIDGET_MYHRM, ...(blocchi ?? []).map(voceDaBlocco)]
  return { voci, blocchi, caricato: blocchi !== null, errore, tabellaMancante, ricarica: leggi }
}

/** Presenza in Home e "Metti in Home" / "Togli dalla Home" per una voce del catalogo. */
export function useHomeWidget() {
  const [layout, setLayout] = useState<HomeWidgetLayoutItem[] | null>(null)

  useEffect(() => {
    let attivo = true
    fetch('/api/settings/home', { cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => {
        if (attivo) setLayout(json?.ok ? normalizeLayout(json.home_widgets) : [])
      })
      .catch(() => {
        if (attivo) setLayout([])
      })
    return () => {
      attivo = false
    }
  }, [])

  const inHome = (v: VoceCatalogo) =>
    !!layout?.some((i) =>
      v.bloccoNome ? i.id === 'blocco_esterno' && i.bloccoConfig?.nome === v.bloccoNome : i.id === v.id
    )

  const cambia = async (v: VoceCatalogo) => {
    if (!layout) return
    const presente = inHome(v)
    let nuovo: HomeWidgetLayoutItem[]
    if (presente) {
      nuovo = layout.filter((i) =>
        v.bloccoNome ? !(i.id === 'blocco_esterno' && i.bloccoConfig?.nome === v.bloccoNome) : i.id !== v.id
      )
    } else {
      const homeId = (v.bloccoNome ? 'blocco_esterno' : v.id) as HomeWidgetId
      const widget = WIDGET_BY_ID.get(homeId)
      if (!widget) return
      nuovo = [
        ...layout,
        {
          key: v.bloccoNome ? `blocco-${v.bloccoNome}` : homeId,
          id: homeId,
          larghezza: widget.larghezzaDefault,
          altezza: widget.altezzaDefault,
          ...(v.bloccoNome ? { bloccoConfig: { nome: v.bloccoNome, titolo: v.titolo } } : {}),
        },
      ]
    }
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
    toast(presente ? `"${v.titolo}" tolto dalla Home.` : `"${v.titolo}" aggiunto alla Home.`)
  }

  return { pronto: layout !== null, inHome, cambia }
}
