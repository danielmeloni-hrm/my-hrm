'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { ArrowLeft, LayoutGrid, Plus } from 'lucide-react'
import AppPage from '@/components/ui/AppPage'
import Drawer from '@/components/ui/Drawer'
import WidgetCard from '@/components/widget/WidgetCard'
import NuovoBloccoAi from '@/components/widget/NuovoBloccoAi'
import { RenderWidget, useCatalogoWidget, useHomeWidget, type VoceCatalogo } from '@/components/widget/catalogo'
import { useWidgetDashboard } from '@/components/widget/useWidgetDashboard'
import { toast } from '@/lib/toast'

/**
 * Impostazioni › Widget: il catalogo dei widget (di MyHRM e dall'AI).
 * Ogni widget è una card con anteprima al passaggio del mouse; da qui si
 * mette in Home o in un'area della propria dashboard, e si aggiungono
 * nuovi widget generati da un'altra AI.
 */

export default function ImpostazioniWidgetPage() {
  const { voci, blocchi, caricato, errore, tabellaMancante } = useCatalogoWidget()
  const home = useHomeWidget()
  const dash = useWidgetDashboard()
  const [cerca, setCerca] = useState('')
  const [tagScelto, setTagScelto] = useState<string | null>(null)
  const [aperta, setAperta] = useState<VoceCatalogo | null>(null)

  const tutteTag = useMemo(
    () => Array.from(new Set(voci.flatMap((v) => v.tag))).sort((a, b) => a.localeCompare(b)),
    [voci]
  )

  const filtrate = voci.filter((v) => {
    const q = cerca.trim().toLowerCase()
    const testo = `${v.titolo} ${v.descrizione} ${v.tag.join(' ')}`.toLowerCase()
    return (!q || testo.includes(q)) && (!tagScelto || v.tag.includes(tagScelto))
  })
  const diMyhrm = filtrate.filter((v) => v.origine === 'myhrm')
  const dallAi = filtrate.filter((v) => v.origine === 'ai')

  const aree = useMemo(
    () => (dash.config?.schede ?? []).flatMap((s) => s.aree.map((a) => ({ schedaId: s.id, areaId: a.id, nome: `${s.nome} › ${a.titolo}` }))),
    [dash.config]
  )

  const aggiungiADashboard = (v: VoceCatalogo, valore: string) => {
    if (!valore) return
    const [schedaId, areaId] = valore.split('|')
    dash.aggiungiWidget(v.id, schedaId, areaId)
    toast(`"${v.titolo}" aggiunto alla dashboard.`)
  }

  const card = (v: VoceCatalogo) => (
    <WidgetCard
      key={v.id}
      voce={v}
      inHome={home.inHome(v)}
      pronto={home.pronto}
      onHome={() => void home.cambia(v)}
      onApri={() => setAperta(v)}
      azioni={
        dash.stato === 'ok' && aree.length > 0 ? (
          <label className="ui-wc-add" title="Aggiungi a un'area della tua dashboard">
            <Plus size={14} aria-hidden="true" />
            <span className="sr-only">Aggiungi {v.titolo} alla dashboard</span>
            <select value="" onChange={(e) => aggiungiADashboard(v, e.target.value)}>
              <option value="">Dashboard…</option>
              {aree.map((a) => (
                <option key={`${a.schedaId}|${a.areaId}`} value={`${a.schedaId}|${a.areaId}`}>
                  {a.nome}
                </option>
              ))}
            </select>
          </label>
        ) : null
      }
    />
  )

  return (
    <AppPage
      title="Widget"
      subtitle="Il catalogo dei widget: passa sull'occhio per l'anteprima, mettili in Home o nella tua dashboard."
      icon={<LayoutGrid size={22} />}
      maxWidth="full"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/settings" className="ui-btn ui-btn-sm ui-btn-ghost">
            <ArrowLeft size={14} aria-hidden="true" />
            Impostazioni
          </Link>
          <Link href="/dashboard_widget" className="ui-btn ui-btn-sm ui-btn-ghost">
            <LayoutGrid size={14} aria-hidden="true" />
            La mia dashboard
          </Link>
          <NuovoBloccoAi esistenti={blocchi ?? []} />
        </div>
      }
    >
      <div className="ui-toolbar mb-4" role="toolbar" aria-label="Filtri">
        <label className="ui-pill-field">
          <span>Cerca</span>
          <input type="search" value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Titolo, descrizione, tag…" />
        </label>
        <div className="ui-wc-tagbar" role="group" aria-label="Filtra per tag">
          <button type="button" className="ui-chip" aria-pressed={tagScelto === null} onClick={() => setTagScelto(null)}>
            Tutti
          </button>
          {tutteTag.map((t) => (
            <button key={t} type="button" className="ui-chip" aria-pressed={tagScelto === t} onClick={() => setTagScelto(tagScelto === t ? null : t)}>
              {t}
            </button>
          ))}
        </div>
      </div>

      <h2 className="ui-wg-sez !mt-2">Widget di MyHRM</h2>
      {diMyhrm.length ? <div className="ui-wc-grid">{diMyhrm.map(card)}</div> : <p className="ui-empty">Nessun widget con questi filtri.</p>}

      <h2 className="ui-wg-sez">Blocchi dall&apos;AI</h2>
      {!caricato ? (
        <p className="ui-meta text-[var(--ui-fg-2)]">Caricamento dei blocchi…</p>
      ) : errore ? (
        <p className="ui-banner" role="alert">
          {errore}
        </p>
      ) : tabellaMancante ? (
        <p className="ui-empty">
          Per ricevere i blocchi esegui <code>supabase/blocchi_widget.sql</code> nel SQL Editor di Supabase.
        </p>
      ) : dallAi.length ? (
        <div className="ui-wc-grid">{dallAi.map(card)}</div>
      ) : (blocchi ?? []).length ? (
        <p className="ui-empty">Nessun blocco con questi filtri.</p>
      ) : (
        <p className="ui-empty">
          Nessun blocco ancora. Con <b>Aggiungi widget dall&apos;AI</b> prepari il prompt per l&apos;altra AI: i blocchi
          compaiono qui da soli al primo caricamento.
        </p>
      )}

      {dash.stato === 'manca' && (
        <p className="mt-4 text-[12px] text-[var(--ui-fg-2)]">
          Per la dashboard personale esegui <code>supabase/widget_dashboard.sql</code> nel SQL Editor di Supabase.
        </p>
      )}

      <Drawer
        open={aperta !== null}
        onClose={() => setAperta(null)}
        eyebrow={aperta?.origine === 'ai' ? 'Blocco dall\'AI' : 'Widget di MyHRM'}
        title={aperta?.titolo ?? ''}
        width={760}
      >
        {aperta && (
          <>
            <p className="m-0 text-sm text-[var(--ui-fg-2)]">{aperta.descrizione}</p>
            <RenderWidget id={aperta.id} />
          </>
        )}
      </Drawer>
    </AppPage>
  )
}
