'use client'

import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDown, ArrowUp, Check, ExternalLink, EyeOff, GripVertical, Link2, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import {
  ID_NASCOSTE,
  MAX_CATEGORIE,
  MAX_LINK,
  MAX_NOME_CATEGORIA,
  MAX_NOME_LINK,
  MAX_NOME_PAGINA,
  MENU_ICONS,
  configPredefinita,
  iconaCategoria,
  idVoceLink,
  normalizzaConfig,
  pulisciUrl,
  vocePerPath,
  type LinkPersonale,
  type MenuConfig,
  type Personalizzazione,
} from '@/lib/menu-config'
import { MENU_EVENT, leggiMenu } from '@/lib/menu-config-client'
import { confirmDialog } from '@/lib/dialogs'
import { toast } from '@/lib/toast'

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

type Contenitori = Record<string, string[]>

/** Nomi e icone personalizzati, condivisi tra le voci senza passarli a mano. */
type CtxPersonalizza = {
  personalizza: Record<string, Personalizzazione>
  inModifica: string | null
  setInModifica: (path: string | null) => void
  cambia: (path: string, patch: Personalizzazione) => void
  ripristina: (path: string) => void
  rinominaLink: (path: string, nome: string) => void
}
const PersonalizzaContext = createContext<CtxPersonalizza | null>(null)

function contenitoriDa(config: MenuConfig): Contenitori {
  const c: Contenitori = { [ID_NASCOSTE]: [...config.nascoste] }
  for (const g of config.gruppi) c[g.id] = [...g.voci]
  return c
}

const ICON_PROPS = { className: 'ui-icon', strokeWidth: 1.5, 'aria-hidden': true } as const

/* ------------------------------------------------------------------ */
/* Voce trascinabile                                                    */
/* ------------------------------------------------------------------ */

function VoceMenu({
  path,
  link,
  destinazioni,
  contenitore,
  onSposta,
}: {
  path: string
  link: LinkPersonale[]
  destinazioni: { id: string; nome: string }[]
  contenitore: string
  onSposta: (path: string, verso: string) => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: path })
  const ctx = useContext(PersonalizzaContext)
  const pers = ctx?.personalizza ?? {}
  const voce = vocePerPath(path, link, pers)
  const originale = vocePerPath(path, link)
  if (!voce || !originale) return null
  const { Icon } = voce
  const eLink = path.startsWith('link:')
  const aperta = ctx?.inModifica === path
  const personalizzata = !!(pers[path]?.icona || (!eLink && pers[path]?.nome))

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex min-h-[44px] flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--ui-card)] py-1 pl-1 pr-2 ${
        isDragging ? 'relative z-10 opacity-80 shadow-[var(--shadow-lg)]' : ''
      }`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="grid h-10 w-9 shrink-0 cursor-grab place-items-center rounded-[var(--radius-md)] text-[var(--ui-fg-2)] hover:bg-[var(--ui-sunken)] active:cursor-grabbing"
        aria-label={`Trascina ${voce.name}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" strokeWidth={1.5} aria-hidden />
      </button>
      <Icon {...ICON_PROPS} />
      <span className="min-w-0 flex-1 truncate text-[14px]" title={voce.external ? voce.path : undefined}>
        {voce.name}
        {voce.external && <span className="ui-meta ml-1.5 text-[11px] text-[var(--ui-fg-2)]">link</span>}
        {personalizzata && !eLink && voce.name !== originale.name && (
          <span className="ui-meta ml-1.5 text-[11px] text-[var(--ui-fg-2)]">({originale.name})</span>
        )}
      </span>
      <button
        type="button"
        className="ui-icon-btn !h-8 !w-8 shrink-0"
        aria-label={aperta ? `Chiudi modifica di ${voce.name}` : `Rinomina o cambia icona di ${voce.name}`}
        aria-expanded={aperta}
        title="Nome e icona"
        onClick={() => ctx?.setInModifica(aperta ? null : path)}
      >
        {aperta ? <Check className="h-4 w-4" strokeWidth={1.5} aria-hidden /> : <Pencil className="h-4 w-4" strokeWidth={1.5} aria-hidden />}
      </button>
      <label className="sr-only" htmlFor={`sposta-${path}`}>
        Sposta {voce.name} in
      </label>
      <select
        id={`sposta-${path}`}
        className="h-8 max-w-[44%] rounded-full border border-[var(--ui-field-border)] bg-[var(--bg)] px-2 text-[12px] text-[var(--ui-fg-2)]"
        value={contenitore}
        onChange={(e) => onSposta(path, e.target.value)}
      >
        {destinazioni.map((d) => (
          <option key={d.id} value={d.id}>
            {d.id === contenitore ? `In: ${d.nome}` : d.nome}
          </option>
        ))}
      </select>
      {aperta && ctx && (
        <ModificaVoce path={path} nome={voce.name} nomeOriginale={originale.name} Icon={Icon} eLink={eLink} ctx={ctx} />
      )}
    </li>
  )
}

function ModificaVoce({
  path,
  nome,
  nomeOriginale,
  Icon,
  eLink,
  ctx,
}: {
  path: string
  nome: string
  nomeOriginale: string
  Icon: LucideIcon
  eLink: boolean
  ctx: CtxPersonalizza
}) {
  const p = ctx.personalizza[path] ?? {}
  const idNome = `nome-voce-${path.replace(/\W+/g, '-')}`
  return (
    <div className="flex w-full basis-full flex-wrap items-center gap-2 border-t border-[var(--ui-divider)] pb-1 pl-10 pt-2">
      <SceltaIcona
        valore={p.icona ?? ''}
        nomeCategoria={nome}
        IconaCorrente={Icon}
        onChange={(icona) => ctx.cambia(path, { icona })}
      />
      <label htmlFor={idNome} className="sr-only">
        Nome nel menu
      </label>
      <input
        id={idNome}
        className="ui-pill-field h-9 min-w-[160px] flex-1 text-[14px]"
        value={eLink ? nome : p.nome ?? ''}
        placeholder={nomeOriginale}
        maxLength={MAX_NOME_PAGINA}
        onChange={(e) => (eLink ? ctx.rinominaLink(path, e.target.value) : ctx.cambia(path, { nome: e.target.value }))}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'Escape') {
            e.preventDefault()
            ctx.setInModifica(null)
          }
        }}
      />
      <button
        type="button"
        className="ui-btn"
        data-variant="ghost"
        disabled={!p.icona && (eLink || !p.nome)}
        onClick={() => ctx.ripristina(path)}
      >
        <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden />
        {eLink ? 'Icona originale' : 'Ripristina'}
      </button>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Contenitore (categoria o pagine nascoste)                            */
/* ------------------------------------------------------------------ */

function ElencoVoci({
  id,
  voci,
  link,
  destinazioni,
  onSposta,
  vuoto,
}: {
  id: string
  voci: string[]
  link: LinkPersonale[]
  destinazioni: { id: string; nome: string }[]
  onSposta: (path: string, verso: string) => void
  vuoto: string
}) {
  const { setNodeRef, isOver } = useDroppable({ id })

  return (
    <SortableContext id={id} items={voci} strategy={verticalListSortingStrategy}>
      <ul
        ref={setNodeRef}
        className={`m-0 flex min-h-[64px] list-none flex-col gap-1.5 rounded-[var(--radius-md)] p-2 transition-colors ${
          isOver ? 'bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)]' : 'bg-[var(--ui-sunken)]'
        }`}
      >
        {voci.length === 0 && (
          <li className="ui-meta grid min-h-[44px] place-items-center text-center">{vuoto}</li>
        )}
        {voci.map((p) => (
          <VoceMenu key={p} path={p} link={link} contenitore={id} destinazioni={destinazioni} onSposta={onSposta} />
        ))}
      </ul>
    </SortableContext>
  )
}

/* ------------------------------------------------------------------ */
/* Scelta dell'icona                                                    */
/* ------------------------------------------------------------------ */

function SceltaIcona({
  valore,
  nomeCategoria,
  onChange,
  IconaCorrente,
}: {
  valore: string
  nomeCategoria: string
  onChange: (icona: string) => void
  /** Icona mostrata quando non ne è scelta una (per le pagine: quella originale). */
  IconaCorrente?: LucideIcon
}) {
  const [aperta, setAperta] = useState(false)
  const Icona = IconaCorrente && !MENU_ICONS[valore] ? IconaCorrente : iconaCategoria(valore)
  const idPannello = `icone-${nomeCategoria.replace(/\W+/g, '-')}-${valore}`

  return (
    <div className="relative">
      <button
        type="button"
        className="ui-icon-btn"
        aria-label={`Icona di ${nomeCategoria}: ${MENU_ICONS[valore]?.etichetta ?? (IconaCorrente ? 'originale' : 'Elenco')}. Cambia icona`}
        aria-expanded={aperta}
        aria-controls={idPannello}
        onClick={() => setAperta((v) => !v)}
      >
        <Icona {...ICON_PROPS} />
      </button>

      {aperta && (
        <div
          id={idPannello}
          role="group"
          aria-label={`Icone per ${nomeCategoria}`}
          className="absolute left-0 top-[calc(100%+6px)] z-30 grid max-h-[260px] w-[248px] grid-cols-6 gap-1 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--ui-card)] p-2 shadow-[var(--shadow-lg)]"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setAperta(false)
          }}
        >
          {Object.entries(MENU_ICONS).map(([nome, { Icon, etichetta }]) => (
            <button
              key={nome}
              type="button"
              aria-pressed={valore === nome}
              aria-label={etichetta}
              title={etichetta}
              className={`grid h-9 w-9 place-items-center rounded-[var(--radius-md)] ${
                valore === nome
                  ? 'bg-[var(--ui-ink-bg)] text-[var(--ui-ink-fg)]'
                  : 'text-[var(--ui-fg)] hover:bg-[var(--ui-sunken)]'
              }`}
              onClick={() => {
                onChange(nome)
                setAperta(false)
              }}
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.5} aria-hidden />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Editor                                                               */
/* ------------------------------------------------------------------ */

export default function MenuEditor() {
  const [gruppi, setGruppi] = useState<MenuConfig['gruppi']>([])
  const [contenitori, setContenitori] = useState<Contenitori>({ [ID_NASCOSTE]: [] })
  const [caricato, setCaricato] = useState(false)
  const [salvataggio, setSalvataggio] = useState(false)
  const [errore, setErrore] = useState('')
  const [tabellaMancante, setTabellaMancante] = useState(false)
  const [modificato, setModificato] = useState(false)
  const [link, setLink] = useState<LinkPersonale[]>([])
  const [nuovoNome, setNuovoNome] = useState('')
  const [nuovoUrl, setNuovoUrl] = useState('')
  const [nuovoGruppo, setNuovoGruppo] = useState('')
  const [erroreLink, setErroreLink] = useState('')
  const [personalizza, setPersonalizza] = useState<Record<string, Personalizzazione>>({})
  const [inModifica, setInModifica] = useState<string | null>(null)

  const applica = (config: MenuConfig) => {
    setGruppi(config.gruppi.map((g) => ({ ...g })))
    setContenitori(contenitoriDa(config))
    setLink((config.link ?? []).map((l) => ({ ...l })))
    setPersonalizza({ ...(config.personalizza ?? {}) })
    setInModifica(null)
  }

  // Configurazione salvata, oppure il menu predefinito con le vecchie
  // preferenze di visibilità (user_sidebar_settings).
  useEffect(() => {
    let attivo = true

    async function init() {
      const stato = await leggiMenu(true)
      let config = stato.config

      if (!config) {
        let visibili: string[] | null = null
        try {
          const res = await fetch('/api/settings/sidebar', { cache: 'no-store' })
          const j = await res.json().catch(() => null)
          visibili =
            Array.isArray(j?.sidebar_visible_paths) && j.sidebar_visible_paths.length > 0
              ? j.sidebar_visible_paths
              : null
        } catch {
          visibili = null
        }
        config = configPredefinita(visibili)
      }

      if (!attivo) return
      applica(config)
      setTabellaMancante(stato.tabellaMancante)
      setCaricato(true)
    }

    init()
    return () => {
      attivo = false
    }
  }, [])

  const destinazioni = useMemo(
    () => [
      ...gruppi.map((g) => ({ id: g.id, nome: g.nome || 'Senza nome' })),
      { id: ID_NASCOSTE, nome: 'Nascoste' },
    ],
    [gruppi]
  )

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const segna = () => {
    setModificato(true)
    setErrore('')
  }

  const trovaContenitore = (id: string): string | undefined => {
    if (id in contenitori) return id
    return Object.keys(contenitori).find((k) => contenitori[k].includes(id))
  }

  const sposta = (path: string, verso: string) => {
    const da = trovaContenitore(path)
    if (!da || da === verso || !(verso in contenitori)) return
    setContenitori((prev) => ({
      ...prev,
      [da]: prev[da].filter((p) => p !== path),
      [verso]: [...prev[verso], path],
    }))
    segna()
  }

  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return
    const da = trovaContenitore(String(active.id))
    const a = trovaContenitore(String(over.id))
    if (!da || !a || da === a) return

    setContenitori((prev) => {
      const sorgente = prev[da].filter((p) => p !== active.id)
      const destinazione = [...prev[a]]
      const indice = destinazione.indexOf(String(over.id))
      destinazione.splice(indice >= 0 ? indice : destinazione.length, 0, String(active.id))
      return { ...prev, [da]: sorgente, [a]: destinazione }
    })
    segna()
  }

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) return
    const da = trovaContenitore(String(active.id))
    const a = trovaContenitore(String(over.id))
    if (!da || !a || da !== a) return

    const voci = contenitori[a]
    const vecchio = voci.indexOf(String(active.id))
    const nuovo = voci.indexOf(String(over.id))
    if (vecchio < 0 || nuovo < 0 || vecchio === nuovo) return

    setContenitori((prev) => ({ ...prev, [a]: arrayMove(prev[a], vecchio, nuovo) }))
    segna()
  }

  const aggiornaGruppo = (id: string, patch: Partial<MenuConfig['gruppi'][number]>) => {
    setGruppi((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)))
    segna()
  }

  const spostaGruppo = (indice: number, delta: number) => {
    setGruppi((prev) => {
      const nuovo = indice + delta
      if (nuovo < 0 || nuovo >= prev.length) return prev
      return arrayMove(prev, indice, nuovo)
    })
    segna()
  }

  const aggiungiGruppo = () => {
    if (gruppi.length >= MAX_CATEGORIE) return
    const id = `g-${Date.now().toString(36)}`
    setGruppi((prev) => [...prev, { id, nome: 'Nuova categoria', icona: 'Layers', voci: [] }])
    setContenitori((prev) => ({ ...prev, [id]: [] }))
    segna()
    requestAnimationFrame(() => document.getElementById(`nome-${id}`)?.focus())
  }

  const eliminaGruppo = async (id: string) => {
    const gruppo = gruppi.find((g) => g.id === id)
    const voci = contenitori[id] ?? []
    if (!gruppo) return

    if (voci.length > 0) {
      const ok = await confirmDialog({
        title: `Eliminare la categoria “${gruppo.nome}”?`,
        message: `Le sue ${voci.length} pagine passano fra le pagine nascoste: potrai rimetterle in un'altra categoria. Il menu cambia solo quando premi “Salva menu”.`,
        confirmLabel: 'Elimina categoria',
        tone: 'danger',
      })
      if (!ok) return
    }

    setGruppi((prev) => prev.filter((g) => g.id !== id))
    setContenitori((prev) => {
      const { [id]: rimosse = [], ...resto } = prev
      return { ...resto, [ID_NASCOSTE]: [...(resto[ID_NASCOSTE] ?? []), ...rimosse] }
    })
    segna()
  }

  const nomeVoce = (id: string) => vocePerPath(id, link)?.name

  const aggiungiLink = () => {
    const nome = nuovoNome.replace(/\s+/g, ' ').trim()
    const url = pulisciUrl(nuovoUrl)
    if (!nome) {
      setErroreLink('Scrivi il nome del link.')
      document.getElementById('nuovo-link-nome')?.focus()
      return
    }
    if (!url) {
      setErroreLink('Indirizzo non valido: deve iniziare con https:// (o http://).')
      document.getElementById('nuovo-link-url')?.focus()
      return
    }
    if (link.length >= MAX_LINK) {
      setErroreLink(`Puoi aggiungere al massimo ${MAX_LINK} link.`)
      return
    }
    const id = `l-${Date.now().toString(36)}`
    const destinazione = nuovoGruppo && nuovoGruppo in contenitori ? nuovoGruppo : gruppi[0]?.id ?? ID_NASCOSTE
    setLink((prev) => [...prev, { id, nome: nome.slice(0, MAX_NOME_LINK), url }])
    setContenitori((prev) => ({ ...prev, [destinazione]: [...(prev[destinazione] ?? []), idVoceLink(id)] }))
    setNuovoNome('')
    setNuovoUrl('')
    setErroreLink('')
    segna()
  }

  const aggiornaLink = (id: string, patch: Partial<LinkPersonale>) => {
    setLink((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)))
    segna()
  }

  const eliminaLink = (id: string) => {
    const voce = idVoceLink(id)
    setLink((prev) => prev.filter((l) => l.id !== id))
    setContenitori((prev) =>
      Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, v.filter((p) => p !== voce)]))
    )
    segna()
  }

  const configCorrente = (): MenuConfig => ({
    gruppi: gruppi.map((g) => ({ ...g, nome: g.nome.trim(), voci: contenitori[g.id] ?? [] })),
    nascoste: contenitori[ID_NASCOSTE] ?? [],
    link: link.map((l) => ({ ...l, nome: l.nome.trim(), url: l.url.trim() })),
    personalizza: Object.fromEntries(
      Object.entries(personalizza)
        .map(([k, v]) => [k, { ...(v.nome?.trim() ? { nome: v.nome.trim() } : {}), ...(v.icona ? { icona: v.icona } : {}) }] as const)
        .filter(([, v]) => v.nome || v.icona)
    ),
  })

  const ctxPersonalizza: CtxPersonalizza = {
    personalizza,
    inModifica,
    setInModifica,
    cambia: (path, patch) => {
      setPersonalizza((prev) => ({ ...prev, [path]: { ...prev[path], ...patch } }))
      segna()
    },
    ripristina: (path) => {
      setPersonalizza((prev) => {
        const next = { ...prev }
        delete next[path]
        return next
      })
      segna()
    },
    rinominaLink: (path, nome) => aggiornaLink(path.slice('link:'.length), { nome }),
  }

  const salva = async () => {
    const config = configCorrente()
    const senzaNome = config.gruppi.filter((g) => !g.nome)

    if (config.gruppi.length === 0) {
      setErrore('Manca almeno una categoria.')
      return
    }
    if (senzaNome.length > 0) {
      setErrore('Manca il nome di una categoria.')
      document.getElementById(`nome-${senzaNome[0].id}`)?.focus()
      return
    }
    const linkNonValido = (config.link ?? []).find((l) => !l.nome || !pulisciUrl(l.url))
    if (linkNonValido) {
      setErrore('Un link ha il nome vuoto o un indirizzo non valido.')
      document.getElementById(`link-url-${linkNonValido.id}`)?.focus()
      return
    }

    setSalvataggio(true)
    setErrore('')

    try {
      const res = await fetch('/api/settings/menu', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config }),
      })
      const json = await res.json().catch(() => null)

      if (!res.ok || !json?.ok) {
        setTabellaMancante(!!json?.tabellaMancante)
        setErrore(json?.message || 'Non è stato possibile salvare il menu.')
        return
      }

      const salvata = normalizzaConfig(json.config)
      if (salvata) applica(salvata)
      setModificato(false)
      window.dispatchEvent(new Event(MENU_EVENT))
      toast('Menu salvato.')
    } catch {
      setErrore('Non è stato possibile salvare il menu. Controlla la connessione e riprova.')
    } finally {
      setSalvataggio(false)
    }
  }

  const ripristina = async () => {
    const ok = await confirmDialog({
      title: 'Ripristinare il menu predefinito?',
      message:
        'Le tue categorie, le icone e l’ordine delle pagine vengono eliminati e il menu torna come quello di partenza.',
      confirmLabel: 'Ripristina',
      tone: 'danger',
    })
    if (!ok) return

    setSalvataggio(true)
    try {
      const res = await fetch('/api/settings/menu', { method: 'DELETE' })
      const json = await res.json().catch(() => null)
      if (!res.ok || !json?.ok) {
        setErrore(json?.message || 'Non è stato possibile ripristinare il menu.')
        return
      }
      applica(configPredefinita(null))
      setModificato(false)
      window.dispatchEvent(new Event(MENU_EVENT))
      toast('Menu ripristinato.')
    } finally {
      setSalvataggio(false)
    }
  }

  if (!caricato) {
    return (
      <p className="ui-meta m-0" role="status">
        Caricamento del menu…
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 text-sm text-[var(--ui-fg-2)]">
        Crea le categorie, scegli la loro icona e trascina le pagine dove preferisci. Con la tastiera:
        porta il focus sulla maniglia, premi Spazio, usa le frecce e di nuovo Spazio; oppure usa il
        menu “Sposta in”. Con la matita accanto a una pagina scegli il nome e l’icona che preferisci.
        Le pagine fra le nascoste non compaiono nel menu.
      </p>

      {tabellaMancante && (
        <p className="ui-card m-0 border-[var(--st-warn)] text-sm" role="status">
          Il menu personalizzato non si può ancora salvare: nel database manca la tabella. Esegui{' '}
          <code className="font-mono text-[13px]">supabase/menu_personalizzato.sql</code> nel SQL Editor
          di Supabase, poi ricarica la pagina.
        </p>
      )}

      <PersonalizzaContext.Provider value={ctxPersonalizza}>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        accessibility={{
          screenReaderInstructions: {
            draggable:
              'Per spostare una pagina premi Spazio, usa le frecce per cambiare posizione o categoria e premi di nuovo Spazio per lasciarla. Esc annulla.',
          },
          announcements: {
            onDragStart: ({ active }) => `Hai preso ${nomeVoce(String(active.id)) ?? 'la pagina'}.`,
            onDragOver: ({ active, over }) =>
              over
                ? `${nomeVoce(String(active.id)) ?? 'La pagina'} è sopra ${
                    nomeVoce(String(over.id)) ?? destinazioni.find((d) => d.id === over.id)?.nome ?? 'una categoria'
                  }.`
                : undefined,
            onDragEnd: ({ active }) => `${nomeVoce(String(active.id)) ?? 'La pagina'} spostata.`,
            onDragCancel: () => 'Spostamento annullato.',
          },
        }}
      >
        <div
          className="grid gap-4"
          style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))' }}
        >
          {gruppi.map((g, i) => (
            <section
              key={g.id}
              className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border)] p-3"
              aria-label={`Categoria ${g.nome || 'senza nome'}`}
            >
              <div className="flex items-center gap-2">
                <SceltaIcona
                  valore={g.icona}
                  nomeCategoria={g.nome || 'categoria'}
                  onChange={(icona) => aggiornaGruppo(g.id, { icona })}
                />
                <label htmlFor={`nome-${g.id}`} className="sr-only">
                  Nome della categoria
                </label>
                <input
                  id={`nome-${g.id}`}
                  className="ui-input !min-h-[40px] flex-1 !px-3 font-medium"
                  value={g.nome}
                  maxLength={MAX_NOME_CATEGORIA}
                  required
                  aria-required="true"
                  onChange={(e) => aggiornaGruppo(g.id, { nome: e.target.value })}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="ui-meta">
                  {(contenitori[g.id] ?? []).length} {(contenitori[g.id] ?? []).length === 1 ? 'pagina' : 'pagine'}
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    className="ui-icon-btn !h-9 !w-9"
                    aria-label={`Sposta la categoria ${g.nome} prima`}
                    disabled={i === 0}
                    onClick={() => spostaGruppo(i, -1)}
                  >
                    <ArrowUp className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="ui-icon-btn !h-9 !w-9"
                    aria-label={`Sposta la categoria ${g.nome} dopo`}
                    disabled={i === gruppi.length - 1}
                    onClick={() => spostaGruppo(i, 1)}
                  >
                    <ArrowDown className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="ui-icon-btn !h-9 !w-9 text-[var(--ui-danger-text)]"
                    aria-label={`Elimina la categoria ${g.nome}`}
                    onClick={() => eliminaGruppo(g.id)}
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                  </button>
                </div>
              </div>

              <ElencoVoci
                id={g.id}
                voci={contenitori[g.id] ?? []}
                link={link}
                destinazioni={destinazioni}
                onSposta={sposta}
                vuoto="Trascina qui le pagine"
              />
            </section>
          ))}

          <section
            className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-dashed border-[var(--ui-field-border)] p-3"
            aria-label="Pagine nascoste"
          >
            <div className="flex min-h-[40px] items-center gap-2">
              <EyeOff {...ICON_PROPS} />
              <span className="font-medium">Pagine nascoste</span>
            </div>
            <span className="ui-meta">Non compaiono nel menu</span>
            <ElencoVoci
              id={ID_NASCOSTE}
              voci={contenitori[ID_NASCOSTE] ?? []}
              link={link}
              destinazioni={destinazioni}
              onSposta={sposta}
              vuoto="Nessuna pagina nascosta"
            />
          </section>
        </div>
      </DndContext>
      </PersonalizzaContext.Provider>

      <section className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border)] p-3" aria-labelledby="link-esterni-titolo">
        <div className="flex items-center gap-2">
          <Link2 {...ICON_PROPS} />
          <h3 id="link-esterni-titolo" className="m-0 text-[15px] font-medium">
            Link esterni
          </h3>
          <span className="ui-meta ml-auto">
            {link.length}/{MAX_LINK}
          </span>
        </div>
        <p className="m-0 text-sm text-[var(--ui-fg-2)]">
          Aggiungi al menu un sito esterno, come una board di ServiceNow o un documento condiviso. Si apre in una nuova
          scheda; dopo averlo aggiunto puoi trascinarlo in un&apos;altra categoria come le pagine.
        </p>

        <form
          className="grid gap-2"
          style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))' }}
          onSubmit={(e) => {
            e.preventDefault()
            aggiungiLink()
          }}
        >
          <label className="flex flex-col gap-1 text-[13px]">
            Nome
            <input
              id="nuovo-link-nome"
              className="ui-input !min-h-[40px] !px-3"
              placeholder="Sprint su ServiceNow"
              value={nuovoNome}
              maxLength={MAX_NOME_LINK}
              onChange={(e) => setNuovoNome(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-[13px]" style={{ gridColumn: 'span 2' }}>
            Indirizzo
            <input
              id="nuovo-link-url"
              type="url"
              inputMode="url"
              className="ui-input !min-h-[40px] !px-3"
              placeholder="https://…"
              value={nuovoUrl}
              onChange={(e) => setNuovoUrl(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-[13px]">
            Categoria
            <select
              className="ui-input !min-h-[40px] !px-3"
              value={nuovoGruppo || gruppi[0]?.id || ID_NASCOSTE}
              onChange={(e) => setNuovoGruppo(e.target.value)}
            >
              {destinazioni.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <button type="submit" className="ui-btn ui-btn-ghost w-full" disabled={link.length >= MAX_LINK}>
              <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden />
              Aggiungi link
            </button>
          </div>
        </form>
        {erroreLink && (
          <p className="ui-error m-0" role="alert">
            {erroreLink}
          </p>
        )}

        {link.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {link.map((l) => {
              const urlValido = Boolean(pulisciUrl(l.url))
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] bg-[var(--ui-sunken)] p-2">
                  <label className="sr-only" htmlFor={`link-nome-${l.id}`}>
                    Nome del link
                  </label>
                  <input
                    id={`link-nome-${l.id}`}
                    className="ui-input !min-h-[36px] min-w-[160px] flex-1 !px-3"
                    value={l.nome}
                    maxLength={MAX_NOME_LINK}
                    onChange={(e) => aggiornaLink(l.id, { nome: e.target.value })}
                  />
                  <label className="sr-only" htmlFor={`link-url-${l.id}`}>
                    Indirizzo del link {l.nome}
                  </label>
                  <input
                    id={`link-url-${l.id}`}
                    type="url"
                    className="ui-input !min-h-[36px] min-w-[220px] flex-[2] !px-3 text-[13px]"
                    value={l.url}
                    aria-invalid={!urlValido}
                    onChange={(e) => aggiornaLink(l.id, { url: e.target.value })}
                  />
                  <a
                    href={urlValido ? l.url : undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ui-icon-btn !h-9 !w-9"
                    aria-label={`Apri ${l.nome} in una nuova scheda`}
                    title="Prova il link"
                  >
                    <ExternalLink className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                  </a>
                  <button
                    type="button"
                    className="ui-icon-btn !h-9 !w-9 text-[var(--ui-danger-text)]"
                    aria-label={`Elimina il link ${l.nome}`}
                    onClick={() => eliminaLink(l.id)}
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="ui-btn ui-btn-ghost"
          onClick={aggiungiGruppo}
          disabled={gruppi.length >= MAX_CATEGORIE}
        >
          <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden />
          Aggiungi categoria
        </button>
        <button type="button" className="ui-btn ui-btn-ghost" onClick={ripristina} disabled={salvataggio}>
          Ripristina predefinito
        </button>

        <p className="ui-error ml-auto" role="alert">
          {errore}
        </p>
        {modificato && !errore && <span className="ui-meta ml-auto">Modifiche non salvate</span>}
        <button type="button" className="ui-btn ui-btn-primary" onClick={salva} disabled={salvataggio}>
          {salvataggio ? 'Salvataggio…' : 'Salva menu'}
          <span className="arr" aria-hidden="true">
            →
          </span>
        </button>
      </div>
    </div>
  )
}
