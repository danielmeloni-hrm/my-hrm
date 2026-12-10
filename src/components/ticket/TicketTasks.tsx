'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Layers,
  Pencil,
  Plus,
  Server,
  StickyNote,
  Trash2,
  Wrench,
  X,
} from 'lucide-react'
import ModalPortal from '@/components/ui/ModalPortal'
import { PLACE_LIST, TOOL_LIST } from '@/components/parametri_ticket/attivita'
import { alertDialog, confirmDialog } from '@/lib/dialogs'
import { toast } from '@/lib/toast'

/* ------------------------------------------------------------------ */
/* Tipi                                                                */
/* ------------------------------------------------------------------ */

export type Dimensione = 'tool' | 'ambiente' | 'applicativo'

/** Stato di una cella. "da_fare" è il default e non viene salvato. */
export type StatoCella = 'da_fare' | 'in_lavorazione' | 'completato' | 'in_attesa'

/** Struttura della versione precedente: conservata per non perdere dati. */
type LegacySubSubTask = {
  id: string
  titolo: string
  completato: boolean
}

type LegacySubTask = {
  id: string
  titolo: string
  completato: boolean
  sottoSottoTask?: LegacySubSubTask[]
}

export type TicketTask = {
  id: string
  /** Codice leggibile e copiabile, es. "TAG0123456-T01". */
  codice?: string
  titolo: string
  note?: string
  completato: boolean
  tool?: string[]
  ambiente?: string[]
  applicativo?: string[]
  /** Stato per cella, chiave = chiaveCella(applicativo, tool, ambiente). Assente = da fare. */
  stati_celle?: Record<string, Exclude<StatoCella, 'da_fare'>>
  creato_at?: string
  aggiornato_at?: string
  /** Sotto-task della versione precedente: non più modificabili, ma conservati. */
  sottoTask?: LegacySubTask[]
}

type Opzione = { id: string | number; nome?: string | null; nome_completo?: string | null }

/** Richiesta di evidenziare un task (es. clic su [ID] nella storia attività). */
export type TaskFocusRequest = { codice: string; nonce: number }

interface TicketTasksProps {
  ticketId: string
  ticketData: any
  onUpdate: (field: string, value: any) => Promise<void>
  isEsselunga: boolean
  applicativiOptions: string[]
  clienti: Opzione[]
  colleghi: Opzione[]
  open: boolean
  onToggle: () => void
  focusRequest?: TaskFocusRequest | null
}

type Riga = { applicativo: string }
type Colonna = { tool: string; ambiente: string }

/* ------------------------------------------------------------------ */
/* Costanti                                                            */
/* ------------------------------------------------------------------ */

const DIM_META: Record<Dimensione, { label: string; icon: typeof Wrench }> = {
  tool: { label: 'Tool', icon: Wrench },
  ambiente: { label: 'Ambiente', icon: Server },
  applicativo: { label: 'Applicativo', icon: Layers },
}

const STATI: StatoCella[] = ['da_fare', 'in_lavorazione', 'completato', 'in_attesa']

const STATO_META: Record<StatoCella, { label: string; cella: string; badge: string }> = {
  da_fare: {
    label: 'Da fare',
    cella: 'bg-gray-50 text-gray-400 border-gray-200 hover:bg-gray-100',
    badge: 'bg-gray-100 text-gray-500 border-gray-200',
  },
  in_lavorazione: {
    label: 'In lavorazione',
    cella: 'bg-yellow-100 text-yellow-800 border-yellow-300 hover:bg-yellow-200',
    badge: 'bg-yellow-100 text-yellow-800 border-yellow-300',
  },
  completato: {
    label: 'Completato',
    cella: 'bg-emerald-500 text-[var(--paper-100)] border-emerald-500 hover:bg-emerald-600',
    badge: 'bg-emerald-100 text-emerald-700 border-emerald-300',
  },
  in_attesa: {
    label: 'In attesa',
    cella: 'bg-red-100 text-red-700 border-red-300 hover:bg-red-200',
    badge: 'bg-red-100 text-red-700 border-red-300',
  },
}

/* ------------------------------------------------------------------ */
/* Utility                                                             */
/* ------------------------------------------------------------------ */

function soloStringhe(valore: unknown): string[] {
  if (!Array.isArray(valore)) return []
  return valore.filter((v): v is string => typeof v === 'string' && v.trim() !== '')
}

function chiaveCella(applicativo: string, tool: string, ambiente: string) {
  return `${applicativo}|${tool}|${ambiente}`
}

function isStatoSalvabile(v: unknown): v is Exclude<StatoCella, 'da_fare'> {
  return v === 'in_lavorazione' || v === 'completato' || v === 'in_attesa'
}

/** Normalizza i task letti dal DB, convertendo anche i formati delle bozze precedenti. */
function leggiTasks(raw: unknown): TicketTask[] {
  if (!Array.isArray(raw)) return []

  return raw
    .filter((t): t is Record<string, any> => Boolean(t) && typeof t === 'object' && 'id' in t)
    .map((t) => {
      let tool = soloStringhe(t.tool)
      let ambiente = soloStringhe(t.ambiente)
      let applicativo = soloStringhe(t.applicativo)

      // Bozza 1: caratteristiche singole { tipo, valore }.
      const vecchie = Array.isArray(t.caratteristiche) ? (t.caratteristiche as any[]) : []
      if (vecchie.length && !tool.length && !ambiente.length && !applicativo.length) {
        const per = (tipo: string) =>
          vecchie
            .filter((c) => c?.tipo === tipo && typeof c?.valore === 'string')
            .map((c) => c.valore as string)
        tool = per('tool')
        ambiente = per('ambiente')
        applicativo = per('applicativo')
      }

      const stati_celle: Record<string, Exclude<StatoCella, 'da_fare'>> = {}
      if (t.stati_celle && typeof t.stati_celle === 'object') {
        for (const [k, v] of Object.entries(t.stati_celle)) {
          if (isStatoSalvabile(v)) stati_celle[k] = v
        }
      }

      // Bozza 2: chiavi "tool|ambiente|applicativo" completate.
      for (const k of soloStringhe(t.combinazioni_completate)) {
        const [tl = '', amb = '', app = ''] = k.split('|')
        const nuova = chiaveCella(app, tl, amb)
        if (!stati_celle[nuova]) stati_celle[nuova] = 'completato'
      }

      const { caratteristiche: _a, combinazioni_completate: _b, ...resto } = t

      return {
        ...(resto as TicketTask),
        id: String(t.id),
        titolo: typeof t.titolo === 'string' ? t.titolo : '',
        note: typeof t.note === 'string' ? t.note : '',
        completato: Boolean(t.completato),
        tool,
        ambiente,
        applicativo,
        stati_celle,
      }
    })
}

function ordinaPer(valori: string[], riferimento: readonly string[]) {
  const pos = (v: string) => {
    const i = riferimento.indexOf(v)
    return i === -1 ? Number.MAX_SAFE_INTEGER : i
  }
  return [...valori].sort((a, b) => pos(a) - pos(b) || a.localeCompare(b))
}

/**
 * Struttura della tabella: righe = applicativi, colonne = tool × ambiente.
 * Una dimensione vuota vale come un solo valore vuoto.
 */
function strutturaTabella(
  task: Pick<TicketTask, 'tool' | 'ambiente' | 'applicativo'>,
  ordineApplicativi: readonly string[]
) {
  const tools = ordinaPer(task.tool ?? [], TOOL_LIST)
  const ambienti = ordinaPer(task.ambiente ?? [], PLACE_LIST)
  const applicativi = ordinaPer(task.applicativo ?? [], ordineApplicativi)

  if (!tools.length && !ambienti.length && !applicativi.length) {
    return { righe: [] as Riga[], colonne: [] as Colonna[] }
  }

  const colonne: Colonna[] = []
  for (const tool of tools.length ? tools : ['']) {
    for (const ambiente of ambienti.length ? ambienti : ['']) {
      colonne.push({ tool, ambiente })
    }
  }

  const righe: Riga[] = (applicativi.length ? applicativi : ['']).map((applicativo) => ({
    applicativo,
  }))

  return { righe, colonne }
}

function chiaviCelle(task: TicketTask, ordineApplicativi: readonly string[]) {
  const { righe, colonne } = strutturaTabella(task, ordineApplicativi)
  const chiavi: string[] = []
  for (const r of righe) {
    for (const c of colonne) chiavi.push(chiaveCella(r.applicativo, c.tool, c.ambiente))
  }
  return chiavi
}

function statoDi(task: TicketTask, chiave: string): StatoCella {
  return task.stati_celle?.[chiave] ?? 'da_fare'
}

function conteggi(task: TicketTask, ordineApplicativi: readonly string[]) {
  const chiavi = chiaviCelle(task, ordineApplicativi)
  const out: Record<StatoCella, number> = {
    da_fare: 0,
    in_lavorazione: 0,
    completato: 0,
    in_attesa: 0,
  }
  for (const k of chiavi) out[statoDi(task, k)] += 1
  return { ...out, totale: chiavi.length }
}

/** Completato se ha celle e sono tutte completate; altrimenti il flag manuale. */
function calcolaCompletato(task: TicketTask, ordineApplicativi: readonly string[]) {
  const chiavi = chiaviCelle(task, ordineApplicativi)
  if (chiavi.length === 0) return task.completato
  return chiavi.every((k) => statoDi(task, k) === 'completato')
}

/** Toglie gli stati delle celle che non esistono più. */
function pulisciStati(task: TicketTask, ordineApplicativi: readonly string[]): TicketTask {
  const valide = new Set(chiaviCelle(task, ordineApplicativi))
  const stati: Record<string, Exclude<StatoCella, 'da_fare'>> = {}
  for (const [k, v] of Object.entries(task.stati_celle ?? {})) {
    if (valide.has(k)) stati[k] = v
  }
  return { ...task, stati_celle: stati }
}

function prossimoStato(stato: StatoCella): StatoCella {
  return STATI[(STATI.indexOf(stato) + 1) % STATI.length]
}

function conStato(task: TicketTask, chiave: string, stato: StatoCella): TicketTask {
  const stati = { ...(task.stati_celle ?? {}) }
  if (stato === 'da_fare') delete stati[chiave]
  else stati[chiave] = stato
  return { ...task, stati_celle: stati }
}

function prefissoCodice(ticketData: any, ticketId: string) {
  const tag = typeof ticketData?.n_tag === 'string' ? ticketData.n_tag.trim() : ''
  return tag ? tag.replace(/\s+/g, '') : `TK-${ticketId.slice(0, 6).toUpperCase()}`
}

function numeroDaCodice(codice?: string) {
  const match = codice?.match(/-T(\d+)$/)
  return match ? parseInt(match[1], 10) : 0
}

/** Assegna un codice ai task che non lo hanno (es. quelli creati prima di questa versione). */
function assegnaCodiciMancanti(tasks: TicketTask[], prefisso: string) {
  let ultimo = tasks.reduce((max, t) => Math.max(max, numeroDaCodice(t.codice)), 0)

  return tasks.map((t) => {
    if (t.codice) return t
    ultimo += 1
    return { ...t, codice: `${prefisso}-T${String(ultimo).padStart(2, '0')}` }
  })
}

/** Codice mostrato/copiato per un task (fallback per i task senza codice). */
function codiceVisibile(task: Pick<TicketTask, 'id' | 'codice'>) {
  return task.codice ?? task.id.slice(0, 8)
}

/**
 * Codici dei task di un ticket, per riconoscere i riferimenti "[CODICE]"
 * scritti nella storia attività.
 */
export function elencoCodiciTask(raw: unknown): Array<{ codice: string; titolo: string }> {
  return leggiTasks(raw).map((t) => ({ codice: codiceVisibile(t), titolo: t.titolo }))
}

/* ------------------------------------------------------------------ */
/* Tabella stati                                                       */
/* ------------------------------------------------------------------ */

function TabellaStati({
  task,
  ordineApplicativi,
  onCambiaStato,
}: {
  task: TicketTask
  ordineApplicativi: readonly string[]
  onCambiaStato: (chiave: string, stato: StatoCella) => void
}) {
  const { righe, colonne } = strutturaTabella(task, ordineApplicativi)
  const [menuAperto, setMenuAperto] = useState<string | null>(null)

  if (righe.length === 0 || colonne.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-gray-200 px-4 py-5 text-center text-xs font-semibold text-gray-400">
        Nessun tool, ambiente o applicativo impostato. Usa la matita per definirli.
      </div>
    )
  }

  const mostraApplicativo = righe.some((r) => r.applicativo !== '')

  const intestazione = (c: Colonna) => {
    if (c.tool && c.ambiente) return { principale: c.tool, secondaria: `(${c.ambiente})` }
    return { principale: c.tool || c.ambiente, secondaria: '' }
  }

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-xl border border-gray-200">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)]">
              {mostraApplicativo && (
                <th className="sticky left-0 z-[1] bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] border-b border-r border-gray-200 px-3 py-2 text-left text-[11px] font-black uppercase tracking-widest text-[#7a93b2]">
                  Applicativo
                </th>
              )}
              {colonne.map((c) => {
                const h = intestazione(c)
                return (
                  <th
                    key={`${c.tool}|${c.ambiente}`}
                    className="border-b border-gray-200 px-3 py-2 text-center whitespace-nowrap"
                  >
                    <div className="text-[11px] font-black uppercase tracking-wider text-[var(--ui-link)]">
                      {h.principale}
                    </div>
                    {h.secondaria && (
                      <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                        {h.secondaria}
                      </div>
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {righe.map((r) => (
              <tr key={r.applicativo || '—'} className="border-b border-gray-100 last:border-b-0">
                {mostraApplicativo && (
                  <td className="sticky left-0 z-[1] bg-white border-r border-gray-200 px-3 py-2 text-[11px] font-black uppercase tracking-wider text-gray-600 whitespace-nowrap">
                    {r.applicativo || '—'}
                  </td>
                )}
                {colonne.map((c) => {
                  const chiave = chiaveCella(r.applicativo, c.tool, c.ambiente)
                  const stato = statoDi(task, chiave)
                  const meta = STATO_META[stato]

                  return (
                    <td key={chiave} className="relative px-1.5 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => onCambiaStato(chiave, prossimoStato(stato))}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          setMenuAperto(menuAperto === chiave ? null : chiave)
                        }}
                        title="Clic: stato successivo · Tasto destro: scegli stato"
                        className={`w-full min-w-[104px] rounded-lg border px-2 py-1.5 text-[11px] font-black uppercase tracking-wider transition-all ${meta.cella}`}
                      >
                        {meta.label}
                      </button>

                      {menuAperto === chiave && (
                        <>
                          <div
                            className="fixed inset-0 z-[70]"
                            onClick={() => setMenuAperto(null)}
                          />
                          <div className="absolute left-1/2 top-full z-[71] mt-1 w-40 -translate-x-1/2 rounded-xl border border-gray-200 bg-white p-1 shadow-xl">
                            {STATI.map((s) => (
                              <button
                                key={s}
                                type="button"
                                onClick={() => {
                                  onCambiaStato(chiave, s)
                                  setMenuAperto(null)
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] font-bold text-gray-700 hover:bg-gray-50"
                              >
                                <span
                                  className={`h-2.5 w-2.5 rounded-full border ${STATO_META[s].badge}`}
                                />
                                {STATO_META[s].label}
                                {s === stato && <Check size={11} className="ml-auto text-[var(--ui-link)]" />}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold uppercase tracking-widest text-gray-400">
        {STATI.map((s) => (
          <span key={s} className="inline-flex items-center gap-1">
            <span className={`h-2.5 w-2.5 rounded-sm border ${STATO_META[s].badge}`} />
            {STATO_META[s].label}
          </span>
        ))}
        <span className="normal-case tracking-normal font-semibold">
          · clic per avanzare, tasto destro per scegliere
        </span>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Componente principale                                               */
/* ------------------------------------------------------------------ */

export default function TicketTasks({
  ticketId,
  ticketData,
  onUpdate,
  isEsselunga,
  applicativiOptions,
  clienti,
  colleghi,
  open,
  onToggle,
  focusRequest,
}: TicketTasksProps) {
  const tasks = useMemo(() => leggiTasks(ticketData?.task), [ticketData?.task])
  const prefisso = prefissoCodice(ticketData, ticketId)

  const [editing, setEditing] = useState<TicketTask | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [copiato, setCopiato] = useState<string | null>(null)
  const [aperti, setAperti] = useState<Record<string, boolean>>({})
  const [bozzeNote, setBozzeNote] = useState<Record<string, string>>({})
  const [evidenziato, setEvidenziato] = useState<{ id: string; nonce: number } | null>(null)
  const ultimaRichiesta = useRef<number | null>(null)

  // Clic su [ID] nella storia attività: apre l'accordion, scorre al task e anima il bordo.
  useEffect(() => {
    if (!focusRequest || !open) return
    if (ultimaRichiesta.current === focusRequest.nonce) return

    const task = tasks.find((t) => codiceVisibile(t) === focusRequest.codice)
    if (!task) return

    ultimaRichiesta.current = focusRequest.nonce
    setAperti((prev) => ({ ...prev, [task.id]: true }))
    setEvidenziato({ id: task.id, nonce: focusRequest.nonce })

    // Niente cleanup: l'effetto rigira a ogni salvataggio dei task e
    // annullerebbe i timer lasciando il bordo acceso.
    window.setTimeout(() => {
      document
        .getElementById(`ticket-task-${task.id}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 60)

    window.setTimeout(() => {
      setEvidenziato((corrente) =>
        corrente?.nonce === focusRequest.nonce ? null : corrente
      )
    }, 3200)
  }, [focusRequest, open, tasks])

  const completati = tasks.filter((t) => calcolaCompletato(t, applicativiOptions)).length

  const salvaTasks = async (lista: TicketTask[]) => {
    const conCodici = assegnaCodiciMancanti(lista, prefisso)
    await onUpdate(
      'task',
      conCodici.map((t) => ({ ...t, completato: calcolaCompletato(t, applicativiOptions) }))
    )
  }

  const aggiornaTask = async (taskId: string, fn: (t: TicketTask) => TicketTask) => {
    const ora = new Date().toISOString()
    await salvaTasks(
      tasks.map((t) => (t.id === taskId ? { ...fn(t), aggiornato_at: ora } : t))
    )
  }

  const apriNuovo = () => {
    const tool =
      typeof ticketData?.tool === 'string' && ticketData.tool.trim()
        ? [ticketData.tool.trim()]
        : []
    const ambiente =
      typeof ticketData?.place === 'string' && ticketData.place.trim()
        ? [ticketData.place.trim()]
        : []
    const applicativo = isEsselunga ? soloStringhe(ticketData?.applicativo) : []

    setIsNew(true)
    setEditing({
      id: crypto.randomUUID(),
      titolo: '',
      note: '',
      completato: false,
      tool,
      ambiente,
      applicativo,
      stati_celle: {},
    })
  }

  const apriModifica = (task: TicketTask) => {
    setIsNew(false)
    setEditing(task)
  }

  const chiudiPopup = () => {
    setEditing(null)
    setIsNew(false)
  }

  const salvaDaPopup = async (task: TicketTask) => {
    const ora = new Date().toISOString()

    const aggiornato = pulisciStati(
      {
        ...task,
        titolo: task.titolo.trim(),
        aggiornato_at: ora,
        creato_at: task.creato_at ?? ora,
      },
      applicativiOptions
    )

    const lista = isNew
      ? [...tasks, aggiornato]
      : tasks.map((t) => (t.id === aggiornato.id ? aggiornato : t))

    await salvaTasks(lista)
    setBozzeNote((prev) => {
      const { [aggiornato.id]: _scarta, ...resto } = prev
      return resto
    })
    if (isNew) setAperti((prev) => ({ ...prev, [aggiornato.id]: true }))
    chiudiPopup()
  }

  const eliminaDaPopup = async (taskId: string) => {
    const conferma = await confirmDialog({
      title: 'Eliminare questo task?',
      message: 'Il task sparirà dal ticket. L’operazione non si può annullare.',
      confirmLabel: 'Elimina task',
      tone: 'danger',
    })
    if (!conferma) return

    await salvaTasks(tasks.filter((t) => t.id !== taskId))
    chiudiPopup()
  }

  const salvaNote = async (task: TicketTask) => {
    const bozza = bozzeNote[task.id]
    if (bozza === undefined || bozza === (task.note ?? '')) return
    await aggiornaTask(task.id, (t) => ({ ...t, note: bozza }))
    setBozzeNote((prev) => {
      const { [task.id]: _scarta, ...resto } = prev
      return resto
    })
  }

  const copiaCodice = async (codice: string) => {
    try {
      await navigator.clipboard.writeText(codice)
      setCopiato(codice)
      setTimeout(() => setCopiato((corrente) => (corrente === codice ? null : corrente)), 1500)
    } catch (error) {
      console.error('Impossibile copiare il codice del task:', error)
    }
  }

  return (
    <div className="mb-6 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      {/* Bordo blu 2px (border 1px + ring 1px) che pulsa quando il task viene richiamato */}
      <style>{`
        @keyframes ticketTaskFocus {
          0%, 100% { box-shadow: 0 0 0 0 rgba(1, 80, 160, 0); }
          50% { box-shadow: 0 0 0 5px rgba(1, 80, 160, 0.25); }
        }
      `}</style>
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between px-6 py-5 bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] hover:bg-[#eef6ff]"
      >
        <div className="text-left">
          <h3 className="text-sm font-black uppercase tracking-widest text-[var(--ui-link)]">Task</h3>
          <p className="text-xs text-gray-400">
            {tasks.length === 0 ? 'Nessun task' : `${completati}/${tasks.length} completati`}
          </p>
        </div>

        {open ? <ChevronUp /> : <ChevronDown />}
      </button>

      {open && (
        <div className="p-3 space-y-2">
          {tasks.length === 0 && (
            <div className="px-4 py-6 text-center text-xs font-semibold text-gray-400">
              Nessun task. Creane uno con il pulsante qui sotto.
            </div>
          )}

          {tasks.map((task) => {
            const n = conteggi(task, applicativiOptions)
            const manuale = n.totale === 0
            const completato = calcolaCompletato(task, applicativiOptions)
            const progress = manuale
              ? task.completato
                ? 100
                : 0
              : (n.completato / n.totale) * 100
            const codice = task.codice ?? task.id.slice(0, 8)
            const isOpen = aperti[task.id] ?? false
            const nota = bozzeNote[task.id] ?? task.note ?? ''

            const inEvidenza = evidenziato?.id === task.id

            return (
              <div
                key={task.id}
                id={`ticket-task-${task.id}`}
                style={
                  inEvidenza
                    ? { animation: 'ticketTaskFocus 1s ease-in-out 3' }
                    : undefined
                }
                className={`relative scroll-mt-24 rounded-2xl border bg-white overflow-hidden shadow-sm transition-all duration-300 ${
                  inEvidenza
                    ? 'border-[var(--ui-link)] ring-1 ring-[var(--focus-ring)]'
                    : 'border-gray-300 hover:border-gray-400'
                }`}
              >
                <div
                  className={`absolute bottom-0 left-0 h-[4px] rounded-r-full transition-all duration-500 ${
                    progress === 100
                      ? 'bg-emerald-500'
                      : progress >= 50
                        ? 'bg-yellow-500'
                        : progress > 0
                          ? 'bg-red-500'
                          : 'bg-gray-200'
                  }`}
                  style={{ width: `${progress}%` }}
                />

                {/* Intestazione accordion */}
                <div className="flex items-center gap-3 p-4">
                  <button
                    type="button"
                    onClick={() =>
                      manuale && aggiornaTask(task.id, (t) => ({ ...t, completato: !t.completato }))
                    }
                    disabled={!manuale}
                    title={
                      manuale
                        ? completato
                          ? 'Segna come da fare'
                          : 'Segna come completato'
                        : 'Si completa quando tutte le celle sono completate'
                    }
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-all ${
                      completato
                        ? 'bg-emerald-500 border-emerald-500 text-[var(--paper-100)]'
                        : 'border-gray-300 text-transparent'
                    } ${manuale ? 'cursor-pointer hover:border-emerald-400' : 'cursor-default'}`}
                  >
                    <Check size={13} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setAperti((prev) => ({ ...prev, [task.id]: !isOpen }))}
                    className="flex flex-1 min-w-0 items-center gap-3 text-left"
                  >
                    <span
                      className={`min-w-0 truncate text-sm font-bold ${
                        completato ? 'line-through text-gray-400' : 'text-gray-800'
                      }`}
                    >
                      {task.titolo || <span className="italic text-gray-400">Senza titolo</span>}
                    </span>

                    {!manuale && (
                      <span className="flex shrink-0 items-center gap-1.5">
                        {(['completato', 'in_lavorazione', 'in_attesa'] as const).map((s) => (
                          <span
                            key={s}
                            title={STATO_META[s].label}
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-black tracking-wider ${STATO_META[s].badge}`}
                          >
                            {s === 'completato' ? `${n.completato}/${n.totale}` : n[s]}
                            <span className="ml-1 hidden font-bold normal-case xl:inline">
                              {STATO_META[s].label.toLowerCase()}
                            </span>
                          </span>
                        ))}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => copiaCodice(codice)}
                    title="Copia ID task"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-2 py-1 font-mono text-[11px] font-bold text-gray-500 hover:border-[var(--ui-link)]/40 hover:text-[var(--ui-link)] transition-all"
                  >
                    {codice}
                    {copiato === codice ? (
                      <Check size={11} className="text-emerald-500" />
                    ) : (
                      <Copy size={11} />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => apriModifica(task)}
                    title="Modifica o elimina"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-blue-50 hover:text-[var(--ui-link)] transition-all"
                  >
                    <Pencil size={14} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setAperti((prev) => ({ ...prev, [task.id]: !isOpen }))}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-50"
                  >
                    {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>
                </div>

                {/* Contenuto accordion */}
                {isOpen && (
                  <div className="space-y-4 border-t border-gray-200 px-4 pb-5 pt-4">
                    <div className="space-y-2">
                      <span className="flex items-center gap-1 text-[11px] font-black uppercase tracking-widest text-gray-400">
                        <StickyNote size={10} /> Note
                      </span>
                      <textarea
                        value={nota}
                        onChange={(e) =>
                          setBozzeNote((prev) => ({ ...prev, [task.id]: e.target.value }))
                        }
                        onBlur={() => salvaNote(task)}
                        rows={3}
                        placeholder="Note sul task..."
                        className="w-full bg-gray-50 border border-gray-200 rounded-lg px-4 py-3 text-sm text-gray-700 outline-none resize-y transition-all focus:ring-2 focus:ring-[var(--focus-ring)]/20 focus:border-[var(--ui-link)]/30"
                      />
                    </div>

                    <TabellaStati
                      task={task}
                      ordineApplicativi={applicativiOptions}
                      onCambiaStato={(chiave, stato) =>
                        aggiornaTask(task.id, (t) => conStato(t, chiave, stato))
                      }
                    />
                  </div>
                )}
              </div>
            )
          })}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={apriNuovo}
              className="inline-flex items-center gap-1.5 bg-[var(--cobalt-500)] text-[var(--paper-100)] px-4 py-2 rounded-xl text-xs font-bold hover:bg-[var(--cobalt-600)] transition-all"
            >
              <Plus size={13} />
              Task
            </button>
          </div>
        </div>
      )}

      {editing && (
        <TaskPopup
          task={editing}
          isNew={isNew}
          codiceAnteprima={
            editing.codice ??
            (isNew
              ? `${prefisso}-T${String(
                  tasks.reduce((m, t) => Math.max(m, numeroDaCodice(t.codice)), 0) + 1
                ).padStart(2, '0')}`
              : editing.id.slice(0, 8))
          }
          ticketData={ticketData}
          isEsselunga={isEsselunga}
          applicativiOptions={applicativiOptions}
          clienti={clienti}
          colleghi={colleghi}
          onClose={chiudiPopup}
          onSave={salvaDaPopup}
          onDelete={isNew ? undefined : () => eliminaDaPopup(editing.id)}
        />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Popup                                                               */
/* ------------------------------------------------------------------ */

interface TaskPopupProps {
  task: TicketTask
  isNew: boolean
  codiceAnteprima: string
  ticketData: any
  isEsselunga: boolean
  applicativiOptions: string[]
  clienti: Opzione[]
  colleghi: Opzione[]
  onClose: () => void
  onSave: (task: TicketTask) => Promise<void>
  onDelete?: () => Promise<void>
}

function TaskPopup({
  task,
  isNew,
  codiceAnteprima,
  ticketData,
  isEsselunga,
  applicativiOptions,
  clienti,
  colleghi,
  onClose,
  onSave,
  onDelete,
}: TaskPopupProps) {
  const [bozza, setBozza] = useState<TicketTask>(task)
  const [salvando, setSalvando] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const valoriDi = (dim: Dimensione) => bozza[dim] ?? []

  const toggleValore = (dim: Dimensione, valore: string) => {
    setBozza((prev) => {
      const attuali = prev[dim] ?? []
      const nuovi = attuali.includes(valore)
        ? attuali.filter((v) => v !== valore)
        : [...attuali, valore]
      return { ...prev, [dim]: nuovi }
    })
  }

  /** Mostra anche valori salvati che non sono più nelle liste (es. rimossi dal DB). */
  const opzioniCon = (dim: Dimensione, base: readonly string[]) => {
    const extra = valoriDi(dim).filter((v) => !base.includes(v))
    return [...base, ...extra]
  }

  const handleSave = async () => {
    if (!bozza.titolo.trim()) {
      setErrore('Inserisci un titolo per il task.')
      return
    }

    setErrore(null)
    setSalvando(true)
    try {
      await onSave(bozza)
    } finally {
      setSalvando(false)
    }
  }

  const nomeCliente =
    clienti.find((c) => String(c.id) === String(ticketData?.cliente_id))?.nome ??
    ticketData?.clienti?.nome ??
    '—'

  const nomeAssegnatario =
    colleghi.find((c) => String(c.id) === String(ticketData?.assignee))?.nome_completo ??
    (ticketData?.assignee ? '—' : 'Non assegnato')

  const ereditati: Array<[string, string]> = [
    ['Ticket', ticketData?.titolo || '—'],
    [ticketData?.tipologia_ticket === 'Incident' ? 'N° Incident' : 'N° TAG', ticketData?.n_tag || '—'],
    ['Cliente', nomeCliente],
    ['Assegnato', nomeAssegnatario],
    ['Stato', ticketData?.stato || '—'],
    ['Priorità', ticketData?.priorita || '—'],
    ['Sprint', ticketData?.sprint || '—'],
    ['Tipo attività', ticketData?.tipo_di_attivita || '—'],
  ]

  const legacy = Array.isArray(task.sottoTask) ? task.sottoTask : []

  const gruppi: Array<{ dim: Dimensione; opzioni: string[] }> = [
    ...(isEsselunga
      ? [{ dim: 'applicativo' as const, opzioni: opzioniCon('applicativo', applicativiOptions) }]
      : []),
    { dim: 'tool', opzioni: opzioniCon('tool', TOOL_LIST) },
    { dim: 'ambiente', opzioni: opzioniCon('ambiente', PLACE_LIST) },
  ]

  const anteprima = pulisciStati(bozza, applicativiOptions)

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose()
        }}
      >
        <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
          {/* Header */}
          <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-gray-100 bg-white px-8 py-5">
            <div>
              <h3 className="text-sm font-black uppercase tracking-widest text-[var(--ui-link)]">
                {isNew ? 'Nuovo task' : 'Modifica task'}
              </h3>
              <span className="font-mono text-[11px] font-bold text-gray-400">
                {codiceAnteprima}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
            >
              <X size={16} />
            </button>
          </div>

          <div className="space-y-7 px-8 py-6">
            {/* Titolo */}
            <div className="space-y-2">
              <label className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                Titolo
              </label>
              <input
                autoFocus
                value={bozza.titolo}
                onChange={(e) => setBozza((prev) => ({ ...prev, titolo: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSave()
                }}
                placeholder="Cosa bisogna fare?"
                className="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-3 text-sm font-semibold text-gray-800 outline-none transition-all focus:ring-2 focus:ring-[var(--focus-ring)]/20 focus:border-[var(--ui-link)]/30"
              />
              {errore && <p className="text-xs font-semibold text-red-500">{errore}</p>}
            </div>

            {/* Valori ereditati */}
            <div className="space-y-3">
              <span className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                Ereditati dal ticket
              </span>
              <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] p-4 md:grid-cols-4">
                {ereditati.map(([label, valore]) => (
                  <div key={label} className="min-w-0">
                    <div className="text-[11px] font-black uppercase tracking-[0.14em] text-[#7a93b2]">
                      {label}
                    </div>
                    <div className="truncate text-xs font-bold text-gray-700" title={valore}>
                      {valore}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Selezione dimensioni */}
            {gruppi.map(({ dim, opzioni }) => {
              const meta = DIM_META[dim]
              const Icona = meta.icon
              const selezionati = valoriDi(dim)

              return (
                <div key={dim} className="space-y-3">
                  <span className="flex items-center gap-1 text-[11px] font-black uppercase tracking-widest text-gray-400">
                    <Icona size={10} /> {meta.label}
                    {selezionati.length > 0 && (
                      <span className="text-[var(--ui-link)]">({selezionati.length})</span>
                    )}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {opzioni.map((valore) => {
                      const attivo = selezionati.includes(valore)
                      return (
                        <button
                          key={valore}
                          type="button"
                          onClick={() => toggleValore(dim, valore)}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase border transition-all ${
                            attivo
                              ? 'bg-[var(--cobalt-500)] text-[var(--paper-100)] border-[var(--ui-link)] shadow-sm'
                              : 'bg-white text-gray-500 border-gray-200 hover:border-[var(--ui-link)]/40 hover:text-[var(--ui-link)]'
                          }`}
                        >
                          {valore}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}

            {/* Note */}
            <div className="space-y-2">
              <span className="flex items-center gap-1 text-[11px] font-black uppercase tracking-widest text-gray-400">
                <StickyNote size={10} /> Note
              </span>
              <textarea
                value={bozza.note ?? ''}
                onChange={(e) => setBozza((prev) => ({ ...prev, note: e.target.value }))}
                rows={3}
                placeholder="Note sul task..."
                className="w-full bg-gray-50 border border-gray-200 rounded-lg px-4 py-3 text-sm text-gray-700 outline-none resize-y transition-all focus:ring-2 focus:ring-[var(--focus-ring)]/20 focus:border-[var(--ui-link)]/30"
              />
            </div>

            {/* Anteprima tabella */}
            <div className="space-y-3">
              <span className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                Tabella stati
              </span>
              <TabellaStati
                task={anteprima}
                ordineApplicativi={applicativiOptions}
                onCambiaStato={(chiave, stato) => setBozza((prev) => conStato(prev, chiave, stato))}
              />
            </div>

            {/* Sotto-task della versione precedente */}
            {legacy.length > 0 && (
              <div className="space-y-2">
                <span className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                  Sotto-task (versione precedente, sola lettura)
                </span>
                <ul className="space-y-1 rounded-xl border border-gray-100 bg-gray-50 p-3 text-xs text-gray-600">
                  {legacy.map((s) => (
                    <li key={s.id}>
                      <span className={s.completato ? 'line-through text-gray-400' : ''}>
                        • {s.titolo || 'Senza titolo'}
                      </span>
                      {Array.isArray(s.sottoSottoTask) && s.sottoSottoTask.length > 0 && (
                        <ul className="ml-4 mt-1 space-y-1">
                          {s.sottoSottoTask.map((ss) => (
                            <li
                              key={ss.id}
                              className={ss.completato ? 'line-through text-gray-400' : ''}
                            >
                              – {ss.titolo || 'Senza titolo'}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-gray-100 bg-white px-8 py-4">
            {onDelete ? (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-[11px] font-black uppercase tracking-widest text-red-600 hover:bg-red-100 transition-all"
              >
                <Trash2 size={13} />
                Elimina
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-black uppercase text-gray-400 hover:text-gray-600"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={salvando}
                className="px-6 py-2.5 bg-[var(--cobalt-500)] text-[var(--paper-100)] rounded-xl text-xs font-black uppercase tracking-widest hover:bg-[var(--cobalt-600)] shadow-lg shadow-blue-900/20 disabled:opacity-50"
              >
                {salvando ? 'Salvataggio...' : 'Salva'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
