'use client'

import Link from 'next/link'
import { useMemo, useRef, useState } from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDown, ArrowUp, Check, GripVertical, LayoutGrid, Pencil, Plus, Settings2, Trash2, X } from 'lucide-react'
import { AggiornamentoBlocco } from '@/components/widget/BloccoEsterno'
import type { InfoBlocco } from '@/lib/blocchi'
import AppPage from '@/components/ui/AppPage'
import Drawer from '@/components/ui/Drawer'
import { RenderWidget, useCatalogoWidget, type VoceCatalogo } from '@/components/widget/catalogo'
import { useWidgetDashboard } from '@/components/widget/useWidgetDashboard'
import { confirmDialog } from '@/lib/dialogs'
import {
  ALTEZZA_AUTO,
  ALTEZZA_MAX,
  ALTEZZA_MIN,
  ALTEZZA_PREDEFINITA,
  COLONNE,
  LARGHEZZA_MIN,
  MAX_AREE,
  MAX_NOME,
  MAX_SCHEDE,
  nuovoId,
  type Area,
  type ConfigDashboard,
  type WidgetInArea,
} from '@/lib/widget-dashboard'

/**
 * Dashboard personale dei widget: schede in alto, filtro per tag, aree con
 * una griglia di widget spostabili e ridimensionabili. Salvata per utente.
 */

const PASSO_ALTEZZA = 20

export default function DashboardWidgetPage() {
  const { config, stato, salvataggio, aggiorna } = useWidgetDashboard()
  const catalogo = useCatalogoWidget()
  const [schedaAttiva, setSchedaAttiva] = useState<string | null>(null)
  const [modifica, setModifica] = useState(false)
  const [tag, setTag] = useState<string[]>([])
  const [aggiungiIn, setAggiungiIn] = useState<string | null>(null)

  const vocePerId = useMemo(() => new Map(catalogo.voci.map((v) => [v.id, v])), [catalogo.voci])
  const scheda = config?.schede.find((s) => s.id === schedaAttiva) ?? config?.schede[0] ?? null

  const tagDellaScheda = useMemo(() => {
    if (!scheda) return []
    const insieme = new Set<string>()
    for (const a of scheda.aree) for (const w of a.widget) for (const t of vocePerId.get(w.widget)?.tag ?? []) insieme.add(t)
    return Array.from(insieme).sort((a, b) => a.localeCompare(b))
  }, [scheda, vocePerId])

  const passaFiltro = (w: WidgetInArea) => {
    if (tag.length === 0 || modifica) return true
    const t = vocePerId.get(w.widget)?.tag ?? []
    return tag.some((x) => t.includes(x))
  }

  // Modifiche alla scheda attiva.
  const cambiaScheda = (fn: (aree: Area[]) => Area[]) =>
    aggiorna((c: ConfigDashboard) => ({
      schede: c.schede.map((s) => (s.id === scheda?.id ? { ...s, aree: fn(s.aree) } : s)),
    }))
  const cambiaArea = (areaId: string, fn: (a: Area) => Area) => cambiaScheda((aree) => aree.map((a) => (a.id === areaId ? fn(a) : a)))

  const nuovaScheda = () => {
    if (!config || config.schede.length >= MAX_SCHEDE) return
    const id = nuovoId('s')
    aggiorna((c) => ({ schede: [...c.schede, { id, nome: 'Nuova dashboard', aree: [{ id: nuovoId('a'), titolo: 'Area', widget: [] }] }] }))
    setSchedaAttiva(id)
    setModifica(true)
  }

  const eliminaScheda = async () => {
    if (!config || !scheda || config.schede.length <= 1) return
    const ok = await confirmDialog({
      title: `Eliminare la dashboard "${scheda.nome}"?`,
      message: 'Spariscono le sue aree e la disposizione dei widget. I widget restano nel catalogo.',
      confirmLabel: 'Elimina',
      tone: 'danger',
    })
    if (!ok) return
    aggiorna((c) => ({ schede: c.schede.filter((s) => s.id !== scheda.id) }))
    setSchedaAttiva(null)
  }

  const spostaInArea = (w: WidgetInArea, da: string, a: string) =>
    cambiaScheda((aree) =>
      aree.map((x) =>
        x.id === da ? { ...x, widget: x.widget.filter((y) => y.key !== w.key) } : x.id === a ? { ...x, widget: [...x.widget, w] } : x
      )
    )

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const fineTrascinamento = (areaId: string) => (e: DragEndEvent) => {
    const { active, over } = e
    if (!over || active.id === over.id) return
    cambiaArea(areaId, (a) => {
      const da = a.widget.findIndex((w) => w.key === active.id)
      const verso = a.widget.findIndex((w) => w.key === over.id)
      return da < 0 || verso < 0 ? a : { ...a, widget: arrayMove(a.widget, da, verso) }
    })
  }

  return (
    <AppPage
      title="Dashboard"
      subtitle={
        stato === 'manca'
          ? 'Anteprima: per salvarla esegui supabase/widget_dashboard.sql in Supabase.'
          : 'I tuoi widget, organizzati in schede e aree.'
      }
      icon={<LayoutGrid size={22} />}
      maxWidth="full"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {salvataggio === 'in_corso' && <span className="ui-meta text-[12px] text-[var(--ui-fg-2)]">Salvataggio…</span>}
          <Link href="/settings/widget" className="ui-btn ui-btn-sm ui-btn-ghost">
            <Settings2 size={14} aria-hidden="true" />
            Catalogo widget
          </Link>
          <button
            type="button"
            className={`ui-btn ui-btn-sm ${modifica ? 'ui-btn-primary' : 'ui-btn-ghost'}`}
            onClick={() => setModifica((v) => !v)}
            disabled={!config}
            aria-pressed={modifica}
          >
            {modifica ? <Check size={14} aria-hidden="true" /> : <Pencil size={14} aria-hidden="true" />}
            {modifica ? 'Fine modifica' : 'Modifica'}
          </button>
        </div>
      }
    >
      {stato === 'carico' && <p className="ui-empty">Caricamento della dashboard…</p>}
      {stato === 'errore' && <p className="ui-banner">Non riesco a leggere la tua dashboard. Ricarica la pagina.</p>}

      {config && scheda && (
        <div className="flex flex-col gap-4">
          {/* Schede */}
          <div className="ui-db-tabs" role="tablist" aria-label="Dashboard">
            {config.schede.map((s) =>
              modifica && s.id === scheda.id ? (
                <span key={s.id} className="ui-db-tab is-active">
                  <label className="sr-only" htmlFor="nome-scheda">
                    Nome della dashboard
                  </label>
                  <input
                    id="nome-scheda"
                    className="ui-db-tab-input"
                    value={s.nome}
                    maxLength={MAX_NOME}
                    onChange={(e) => aggiorna((c) => ({ schede: c.schede.map((x) => (x.id === s.id ? { ...x, nome: e.target.value } : x)) }))}
                  />
                </span>
              ) : (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={s.id === scheda.id}
                  className={`ui-db-tab ${s.id === scheda.id ? 'is-active' : ''}`}
                  onClick={() => {
                    setSchedaAttiva(s.id)
                    setTag([])
                  }}
                >
                  {s.nome}
                </button>
              )
            )}
            {modifica && (
              <>
                <button type="button" className="ui-db-tab ui-db-tab-add" onClick={nuovaScheda} disabled={config.schede.length >= MAX_SCHEDE}>
                  <Plus size={14} aria-hidden="true" /> Scheda
                </button>
                {config.schede.length > 1 && (
                  <button type="button" className="ui-kc-icon ui-kc-icon-danger" onClick={() => void eliminaScheda()} aria-label={`Elimina la dashboard ${scheda.nome}`} title="Elimina questa dashboard">
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                )}
              </>
            )}
          </div>

          {/* Tag */}
          {!modifica && tagDellaScheda.length > 0 && (
            <div className="ui-wc-tagbar" role="group" aria-label="Filtra per tag">
              <button type="button" className="ui-chip" aria-pressed={tag.length === 0} onClick={() => setTag([])}>
                Tutti
              </button>
              {tagDellaScheda.map((t) => (
                <button
                  key={t}
                  type="button"
                  className="ui-chip"
                  aria-pressed={tag.includes(t)}
                  onClick={() => setTag((prima) => (prima.includes(t) ? prima.filter((x) => x !== t) : [...prima, t]))}
                >
                  {t}
                </button>
              ))}
            </div>
          )}

          {/* Aree */}
          {scheda.aree.map((area, i) => {
            const visibili = area.widget.filter(passaFiltro)
            if (!modifica && visibili.length === 0 && (tag.length > 0 || area.widget.length === 0)) {
              return tag.length > 0 ? null : (
                <section key={area.id} className="ui-db-area">
                  <h2 className="ui-db-area-t">{area.titolo}</h2>
                  <p className="ui-empty !p-5">Area vuota: premi Modifica per aggiungere widget.</p>
                </section>
              )
            }
            return (
              <section key={area.id} className="ui-db-area" data-modifica={modifica || undefined} aria-label={area.titolo}>
                <div className="ui-db-area-h">
                  {modifica ? (
                    <>
                      <label className="sr-only" htmlFor={`area-${area.id}`}>
                        Titolo dell&apos;area
                      </label>
                      <input
                        id={`area-${area.id}`}
                        className="ui-input ui-db-area-input"
                        value={area.titolo}
                        maxLength={MAX_NOME}
                        onChange={(e) => cambiaArea(area.id, (a) => ({ ...a, titolo: e.target.value }))}
                      />
                      <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={() => setAggiungiIn(area.id)}>
                        <Plus size={14} aria-hidden="true" /> Widget
                      </button>
                      <button type="button" className="ui-kc-icon" disabled={i === 0} onClick={() => cambiaScheda((aree) => arrayMove(aree, i, i - 1))} aria-label="Sposta l'area su">
                        <ArrowUp size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="ui-kc-icon"
                        disabled={i === scheda.aree.length - 1}
                        onClick={() => cambiaScheda((aree) => arrayMove(aree, i, i + 1))}
                        aria-label="Sposta l'area giù"
                      >
                        <ArrowDown size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="ui-kc-icon ui-kc-icon-danger"
                        onClick={async () => {
                          if (area.widget.length > 0) {
                            const ok = await confirmDialog({
                              title: `Eliminare l'area "${area.titolo}"?`,
                              message: `I suoi ${area.widget.length} widget spariscono da questa dashboard (restano nel catalogo).`,
                              confirmLabel: 'Elimina area',
                              tone: 'danger',
                            })
                            if (!ok) return
                          }
                          cambiaScheda((aree) => aree.filter((a) => a.id !== area.id))
                        }}
                        aria-label={`Elimina l'area ${area.titolo}`}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <h2 className="ui-db-area-t">{area.titolo}</h2>
                  )}
                </div>

                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={fineTrascinamento(area.id)}>
                  <SortableContext items={visibili.map((w) => w.key)} strategy={rectSortingStrategy}>
                    <div className="ui-db-grid">
                      {visibili.map((w) => (
                        <CellaWidget
                          key={w.key}
                          w={w}
                          voce={vocePerId.get(w.widget)}
                          catalogoCaricato={catalogo.caricato}
                          modifica={modifica}
                          aree={scheda.aree.map((a) => ({ id: a.id, titolo: a.titolo }))}
                          areaId={area.id}
                          onCambia={(patch) =>
                            cambiaArea(area.id, (a) => ({ ...a, widget: a.widget.map((x) => (x.key === w.key ? { ...x, ...patch } : x)) }))
                          }
                          onTogli={() => cambiaArea(area.id, (a) => ({ ...a, widget: a.widget.filter((x) => x.key !== w.key) }))}
                          onSposta={(verso) => spostaInArea(w, area.id, verso)}
                        />
                      ))}
                      {modifica && visibili.length === 0 && (
                        <button type="button" className="ui-db-vuota" onClick={() => setAggiungiIn(area.id)}>
                          <Plus size={16} aria-hidden="true" /> Aggiungi un widget a quest&apos;area
                        </button>
                      )}
                    </div>
                  </SortableContext>
                </DndContext>
              </section>
            )
          })}

          {modifica && (
            <button
              type="button"
              className="ui-btn ui-btn-ghost self-start"
              disabled={scheda.aree.length >= MAX_AREE}
              onClick={() => cambiaScheda((aree) => [...aree, { id: nuovoId('a'), titolo: 'Nuova area', widget: [] }])}
            >
              <Plus size={15} aria-hidden="true" /> Nuova area
            </button>
          )}
        </div>
      )}

      <SceltaWidget
        aperto={aggiungiIn !== null}
        voci={catalogo.voci}
        onClose={() => setAggiungiIn(null)}
        onScegli={(v) => {
          if (!aggiungiIn) return
          cambiaArea(aggiungiIn, (a) => ({ ...a, widget: [...a.widget, { key: nuovoId('w'), widget: v.id, larghezza: 6, altezza: ALTEZZA_PREDEFINITA }] }))
        }}
      />
    </AppPage>
  )
}

function CellaWidget({
  w,
  voce,
  catalogoCaricato,
  modifica,
  aree,
  areaId,
  onCambia,
  onTogli,
  onSposta,
}: {
  w: WidgetInArea
  voce: VoceCatalogo | undefined
  catalogoCaricato: boolean
  modifica: boolean
  aree: { id: string; titolo: string }[]
  areaId: string
  onCambia: (patch: Partial<WidgetInArea>) => void
  onTogli: () => void
  onSposta: (areaId: string) => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: w.key,
    disabled: !modifica,
  })
  const cella = useRef<HTMLElement | null>(null)
  const [info, setInfo] = useState<InfoBlocco | null>(null)
  // Misure mentre si trascina la maniglia: si salvano solo al rilascio.
  const [anteprima, setAnteprima] = useState<{ larghezza: number; altezza: number } | null>(null)
  const inizio = useRef<{ x: number; y: number; px: number; h: number; colonna: number; gap: number } | null>(null)

  const larghezza = anteprima?.larghezza ?? w.larghezza
  const altezza = anteprima?.altezza ?? w.altezza
  const automatica = altezza === ALTEZZA_AUTO

  const Icon = voce?.Icon
  const titolo = voce?.titolo ?? (catalogoCaricato ? 'Widget non disponibile' : 'Caricamento…')

  const limitaH = (h: number) => Math.min(ALTEZZA_MAX, Math.max(ALTEZZA_MIN, Math.round(h / PASSO_ALTEZZA) * PASSO_ALTEZZA))
  const limitaL = (l: number) => Math.min(COLONNE, Math.max(LARGHEZZA_MIN, Math.round(l)))

  const iniziaRidimensiona = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = cella.current
    const griglia = el?.parentElement
    if (!el || !griglia) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const gap = parseFloat(getComputedStyle(griglia).columnGap) || 14
    const colonna = (griglia.clientWidth - gap * (COLONNE - 1)) / COLONNE
    const r = el.getBoundingClientRect()
    inizio.current = { x: e.clientX, y: e.clientY, px: r.width, h: r.height, colonna, gap }
    setAnteprima({ larghezza: w.larghezza, altezza: automatica ? limitaH(r.height) : w.altezza })
  }
  const muoviRidimensiona = (e: React.PointerEvent<HTMLButtonElement>) => {
    const s = inizio.current
    if (!s) return
    const nuovaL = limitaL((s.px + (e.clientX - s.x) + s.gap) / (s.colonna + s.gap))
    const nuovaH = limitaH(s.h + (e.clientY - s.y))
    setAnteprima({ larghezza: nuovaL, altezza: nuovaH })
  }
  const fineRidimensiona = () => {
    if (anteprima && (anteprima.larghezza !== w.larghezza || anteprima.altezza !== w.altezza)) onCambia(anteprima)
    inizio.current = null
    setAnteprima(null)
  }
  const tastiera = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const h = automatica ? ALTEZZA_PREDEFINITA : w.altezza
    const passo = e.shiftKey ? 100 : 40
    if (e.key === 'ArrowRight') onCambia({ larghezza: limitaL(w.larghezza + 1) })
    else if (e.key === 'ArrowLeft') onCambia({ larghezza: limitaL(w.larghezza - 1) })
    else if (e.key === 'ArrowDown') onCambia({ altezza: limitaH(h + passo) })
    else if (e.key === 'ArrowUp') onCambia({ altezza: limitaH(h - passo) })
    else return
    e.preventDefault()
  }

  return (
    <article
      ref={(el) => {
        setNodeRef(el)
        cella.current = el
      }}
      className="ui-card ui-db-cell"
      data-col={larghezza >= 8 ? 'larga' : 'stretta'}
      data-auto={automatica || undefined}
      data-trascina={isDragging || undefined}
      data-ridimensiona={anteprima ? true : undefined}
      style={
        {
          transform: CSS.Translate.toString(transform),
          transition: anteprima ? undefined : transition,
          '--db-col': larghezza,
          '--db-h': automatica ? 'auto' : `${altezza}px`,
        } as React.CSSProperties
      }
    >
      <header className="ui-db-cell-h">
        {modifica && (
          <button type="button" ref={setActivatorNodeRef} className="ui-db-grip" aria-label={`Trascina ${titolo}`} {...attributes} {...listeners}>
            <GripVertical size={15} aria-hidden="true" />
          </button>
        )}
        {Icon && <Icon size={15} className="shrink-0 text-[var(--ui-link)]" aria-hidden="true" />}
        <h3 className="ui-db-cell-t">{titolo}</h3>
        {info && !modifica && <AggiornamentoBlocco iso={info.aggiornato_il} />}
        {modifica && (
          <span className="ui-bl-meta" aria-live="polite">
            {larghezza}/{COLONNE} · {automatica ? 'auto' : `${altezza} px`}
          </span>
        )}
        {modifica && (
          <button type="button" className="ui-kc-icon ui-kc-icon-danger" onClick={onTogli} aria-label={`Togli ${titolo}`} title="Togli dalla dashboard">
            <X size={15} aria-hidden="true" />
          </button>
        )}
      </header>

      {modifica && (
        <div className="ui-db-cell-tools">
          <label className="ui-db-check">
            <input
              type="checkbox"
              checked={automatica}
              onChange={(e) => onCambia({ altezza: e.target.checked ? ALTEZZA_AUTO : ALTEZZA_PREDEFINITA })}
            />
            Altezza automatica
          </label>
          {aree.length > 1 && (
            <label>
              <span className="sr-only">Sposta in un&apos;altra area</span>
              <select value={areaId} onChange={(e) => onSposta(e.target.value)}>
                {aree.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id === areaId ? `In: ${a.titolo}` : `Sposta in: ${a.titolo}`}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      <div className="ui-db-cell-body" aria-hidden={modifica || undefined}>
        {voce ? (
          <RenderWidget id={w.widget} compatto={larghezza <= 4} onInfoBlocco={setInfo} aggiornamentoInterno={false} />
        ) : catalogoCaricato ? (
          <p className="ui-empty m-0 !p-4">Questo widget non è più nel catalogo: toglilo in modifica.</p>
        ) : null}
      </div>

      {modifica && (
        <button
          type="button"
          className="ui-db-resize"
          aria-label={`Ridimensiona ${titolo}: frecce sinistra e destra per la larghezza, su e giù per l'altezza`}
          title="Trascina per ridimensionare (o usa le frecce)"
          onPointerDown={iniziaRidimensiona}
          onPointerMove={muoviRidimensiona}
          onPointerUp={fineRidimensiona}
          onPointerCancel={fineRidimensiona}
          onKeyDown={tastiera}
        />
      )}
    </article>
  )
}

function SceltaWidget({
  aperto,
  voci,
  onClose,
  onScegli,
}: {
  aperto: boolean
  voci: VoceCatalogo[]
  onClose: () => void
  onScegli: (v: VoceCatalogo) => void
}) {
  const [cerca, setCerca] = useState('')
  const filtrate = voci.filter((v) => `${v.titolo} ${v.descrizione} ${v.tag.join(' ')}`.toLowerCase().includes(cerca.trim().toLowerCase()))
  return (
    <Drawer open={aperto} onClose={onClose} eyebrow="Dashboard" title="Aggiungi un widget" width={560}>
      <label className="ui-pill-field w-full">
        <span>Cerca</span>
        <input type="search" value={cerca} onChange={(e) => setCerca(e.target.value)} autoFocus placeholder="Titolo, descrizione, tag…" />
      </label>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {filtrate.map((v) => (
          <li key={v.id} className="ui-tc-riga">
            <v.Icon size={16} className="shrink-0 text-[var(--ui-link)]" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{v.titolo}</span>
              <span className="block truncate text-[12px] text-[var(--ui-fg-2)]">{v.descrizione}</span>
            </span>
            <button
              type="button"
              className="ui-btn ui-btn-sm ui-btn-ink"
              onClick={() => {
                onScegli(v)
                onClose()
              }}
            >
              <Plus size={14} aria-hidden="true" /> Aggiungi
            </button>
          </li>
        ))}
        {filtrate.length === 0 && <li className="ui-empty !p-4">Nessun widget trovato.</li>}
      </ul>
      <p className="m-0 text-[12px] text-[var(--ui-fg-2)]">
        Mancano widget? In <Link href="/settings/widget" className="ui-link-arrow !min-h-0">Impostazioni › Widget</Link> puoi
        aggiungerne di nuovi dall&apos;AI.
      </p>
    </Drawer>
  )
}
