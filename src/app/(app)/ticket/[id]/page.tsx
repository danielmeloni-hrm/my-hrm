'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { useTicket } from '../../hooks/useTicket'
import MailThread from '@/components/ticket/MailThread'
import TicketEmailSummary from '@/components/ticket/TicketEmailSummary'
import TicketEmailNotesSync from '@/components/ticket/TicketEmailNotesSync'
import { isNotaDaEmail, senzaMarcatoreEmail } from '@/lib/storia-ticket'
import {
  AMBIENTI_RILASCIO,
  FLAG_STORIA_RE,
  conTagRilascio,
  flagRilascio,
  type AmbienteRilascio,
} from '@/lib/rilasci'
import NotaEmailView, { IconeNotaEmail } from '@/components/ticket/NotaEmailView'
import ReleasePipeline from '@/components/ticket/ReleasePipeline'
import TicketTasks, {
  elencoCodiciTask,
  type TaskFocusRequest,
} from '@/components/ticket/TicketTasks'
import { SectionLabel, PrimaryTextarea } from '@/components/ui/ticket-ui'
import AppPage from '@/components/ui/AppPage'
import {
  ArrowLeft,
  MessageSquare,
  Activity,
  CheckCircle2,
  Layers,
  Star,
  User,
  Pencil,
  ExternalLink,
  Trash2,
  TriangleAlert,
  ChevronDown,
  ChevronUp,
  CalendarRange,
  Pin,
  CheckSquare,
  Plus,
  Phone,
  FileText,
  Mail,
  Link2,
  Rocket,
} from 'lucide-react'
import {
  APPLICATIVI_LIST,
  TOOL_LIST,
  ATTIVITA_LIST,
  SPRINT_LIST,
  STATO_TICKET_LIST,
  TIPOLOGIA_TICKET,
  PRIORITA_LIST,
} from "@/components/parametri_ticket/attivita";
import { alertDialog, confirmDialog } from '@/lib/dialogs'
import { toast } from '@/lib/toast'

/**
 * Gli stati arrivano da STATO_TICKET_LIST (@/components/parametri_ticket/attivita),
 * unica fonte di verità condivisa con "Tutte Attività" e "I miei ticket".
 * NON reintrodurre una lista locale: valori diversi dalla lista canonica
 * (es. "Attenzione Andrea" invece di "Attenzione di Andrea") vengono salvati
 * a DB ma non trovano corrispondenza nelle altre pagine, che mostrano
 * lo stato sbagliato.
 */
const STATO_OPTIONS = STATO_TICKET_LIST


const SPRINT_OPTIONS = ['Sprint', 'Opex', 'Backlog', 'Progetto Separato']

const TIPO_ATTIVITA_OPTIONS = [
  'Preanalisi',
  'Evolutive GA4',
  'Evolutiva BQ',
  'Incident Resolution',
  'Reporting',
  'Formazione',
  'Supporto Funzionale Business',
  'Analisi degli impatti',
  'Supporto Tecnico',
]

const APPLICATIVI_OPTIONS = [
  'APPECOM',
  'ECOM35',
  'EOL',
  'ESB',
  'IST35',
  'GCW',
  'Parafarmacia',
]

const MONTH_NAMES = [
  'GENNAIO',
  'FEBBRAIO',
  'MARZO',
  'APRILE',
  'MAGGIO',
  'GIUGNO',
  'LUGLIO',
  'AGOSTO',
  'SETTEMBRE',
  'OTTOBRE',
  'NOVEMBRE',
  'DICEMBRE',
]

const PRIORITA_OPTIONS = ['Bassa', 'Media', 'Alta', 'Urgente']

const ui = {
  card: 'bg-white border border-gray-200 rounded-xl shadow-sm',
  sectionTitle:
    'text-xs font-black text-[var(--ui-link)] uppercase tracking-widest border-b border-gray-100 pb-3',
  label: 'text-[11px] font-black uppercase tracking-widest text-gray-400',
  field:
    'w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-3 text-sm font-semibold text-gray-800 outline-none transition-all focus:ring-2 focus:ring-[var(--focus-ring)]/20 focus:border-[var(--ui-link)]/30',
  select:
    'w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-3 text-sm font-semibold text-gray-800 outline-none transition-all focus:ring-2 focus:ring-[var(--focus-ring)]/20 focus:border-[var(--ui-link)]/30',
  textarea:
    'w-full bg-gray-50 border border-gray-200 rounded-lg px-4 py-3 text-sm text-gray-700 outline-none resize-none transition-all focus:ring-2 focus:ring-[var(--focus-ring)]/20 focus:border-[var(--ui-link)]/30',
  metaBlock: 'flex flex-col gap-2',
}

type FileLink = {
  nome_file: string
  link: string
}

const defaultSections = {
  storiaAttivita: true,
  task: true,
  noteTecniche: true,
  noteImportanti: true,
  projectMetrics: true,
  gestioneHRM: true,
  mailThread: true,
  releasePipeline: true,
}

function groupLogsByMonth(logs: string[]) {
  const grouped: Record<string, string[]> = {}

  logs.forEach((log) => {
    const match = log.match(/^\[(\d{4})-(\d{2})-(\d{2})\]/)
    if (!match) return

    const [, year, month, day] = match
    const key = `${year}-${month}`

    if (!grouped[key]) grouped[key] = []
    grouped[key].push(`${day}/${month} ${log.replace(match[0], '').trim()}`)
  })

  return grouped
}

export default function TicketDettaglioPage() {
  const params = useParams()
  const id = Array.isArray(params?.id) ? params.id[0] : params?.id
  const [tagHours, setTagHours] = useState<number | null>(null)
  const [canShowTicketHours, setCanShowTicketHours] = useState<boolean>(false)
  const router = useRouter()
  const supabase = createClient()
  const { ticketData, handleUpdate, loading, saving, colleghi, clienti, setTicketData } = useTicket(id)

  // Note prese dalle email dall'AI: aggiornano solo lo stato locale, il
  // salvataggio l'ha già fatto l'API.
  const aggiornaStoriaDaEmail = useCallback(
    (storia: string[]) => {
      setTicketData((prev: any) => (prev ? { ...prev, storia_ticket: storia } : prev))
    },
    [setTicketData]
  )

  // Elenco applicativi caricato da database (fallback alla lista statica).
  const [applicativiDb, setApplicativiDb] = useState<string[] | null>(null)

  useEffect(() => {
    let annullato = false

    supabase
      .from('applicativi')
      .select('nome')
      .eq('attivo', true)
      .order('ordine', { ascending: true })
      .then(({ data, error }) => {
        if (annullato || error || !data) return
        setApplicativiDb(data.map((r: { nome: string }) => r.nome))
      })

    return () => {
      annullato = true
    }
  }, [supabase])

  // Applicativi da mostrare: quelli del DB o la lista predefinita.
  const applicativiOptions =
    applicativiDb && applicativiDb.length > 0
      ? applicativiDb
      : APPLICATIVI_OPTIONS

  /**
   * Stati che chiudono l'attività.
   * Il confronto è sul prefisso: copre sia "Completato" sia le varianti
   * tipo "Completato - In attesa di chiusura TAG" senza doverle elencare.
   */
  const isStatoCompletato = (stato: unknown) =>
    String(stato ?? '')
      .trim()
      .toLowerCase()
      .startsWith('completato')

  const isTicketCompletato = isStatoCompletato(ticketData?.stato)

  /**
   * Al passaggio a completato proponiamo la data di oggi se non c'è già,
   * così il campo non resta vuoto per dimenticanza.
   */
  const handleStatoChange = async (nuovoStato: string) => {
    await handleUpdate('stato', nuovoStato)

    if (isStatoCompletato(nuovoStato) && !ticketData?.data_chiusura_attivita) {
      await handleUpdate(
        'data_chiusura_attivita',
        new Date().toISOString().slice(0, 10)
      )
    }
  }

  useEffect(() => {
    const fetchTagHours = async () => {
      const voceCalendario = ticketData?.voce_calendario?.trim()

      if (!voceCalendario) {
        setTagHours(null)
        return
      }

      try {
        const sheetId = '1HrbA7vxZOuCK2bR6XQIy5nq4fVJhYh-SYsmDVGUGbco'
        const gid = '1523798548'
        const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?gid=${gid}&tqx=out:json`

        const res = await fetch(url)
        const text = await res.text()

        const jsonText = text.substring(47, text.length - 2)
        const data = JSON.parse(jsonText)
        const rows = data.table.rows || []

        const normalizeNumber = (value: unknown) => {
          if (typeof value === 'number') return value
          if (typeof value === 'string') {
            return parseFloat(value.replace(/\./g, '').replace(',', '.')) || 0
          }
          return 0
        }

        const total = rows.reduce((sum: number, row: any) => {
          const voce = row?.c?.[0]?.v?.toString()?.trim()
          const hoursValue = row?.c?.[1]?.v

          if (voce === voceCalendario) {
            return sum + normalizeNumber(hoursValue)
          }

          return sum
        }, 0)

        setTagHours(total)
      } catch (error) {
        console.error('Errore caricamento ore attività:', error)
        setTagHours(null)
      }
    }

    fetchTagHours()
  }, [ticketData?.voce_calendario])

  const [deleting, setDeleting] = useState(false)
  const [showTagEditor, setShowTagEditor] = useState(false)
  const [showVisibilityPanel, setShowVisibilityPanel] = useState(false)

  const [tempTag, setTempTag] = useState('')
  const [tempLink, setTempLink] = useState('')
  const [tempTicketCollegato, setTempTicketCollegato] = useState('')
  const [tempTicketCollegatoLink, setTempTicketCollegatoLink] = useState('')

  const [newLogNote, setNewLogNote] = useState('')
  const [logDate, setLogDate] = useState(() => new Date().toISOString().split('T')[0])
const [openSections, setOpenSections] = useState(defaultSections)

  // Storia attività: area scrollabile, parte dalle note più recenti (in fondo).
  const storiaScrollRef = useRef<HTMLDivElement | null>(null)
  const notaRef = useRef<HTMLTextAreaElement | null>(null)
  const numeroNoteStoria = Array.isArray(ticketData?.storia_ticket)
    ? ticketData.storia_ticket.length
    : 0

  useEffect(() => {
    if (loading || !openSections.storiaAttivita) return
    const el = storiaScrollRef.current
    if (!el) return
    const frame = requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight
    })
    return () => cancelAnimationFrame(frame)
  }, [loading, numeroNoteStoria, openSections.storiaAttivita])

  // Riferimenti "[ID TASK]" nella storia attività.
  const codiciTask = useMemo(() => elencoCodiciTask(ticketData?.task), [ticketData?.task])
  const [taskFocus, setTaskFocus] = useState<TaskFocusRequest | null>(null)

useEffect(() => {
  if (!ticketData) return

  setOpenSections({
    ...defaultSections,
    ...(ticketData.componenti_visibili || {}),
  })
}, [ticketData])
  

  const [showFileModal, setShowFileModal] = useState(false)
  const [newFiles, setNewFiles] = useState<FileLink[]>([{ nome_file: '', link: '' }])

  useEffect(() => {
    if (!ticketData) return

    // Incident: n_tag = padre, l'INC figlio vive in inc_figlio.
    // Altri ticket: resta il ticket_collegato (change collegata).
    const incident = ticketData.tipologia_ticket === 'Incident'

    setTempTag(ticketData.n_tag || '')
    setTempLink(ticketData.link_tag || '')
    setTempTicketCollegato(
      (incident ? ticketData.inc_figlio : ticketData.ticket_collegato) || ''
    )
    setTempTicketCollegatoLink(
      (incident
        ? ticketData.inc_figlio_link
        : ticketData.ticket_collegato_link) || ''
    )
  }, [ticketData])
  useEffect(() => {
    const loadProfileSettings = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (!user) return

        const { data, error } = await supabase
          .from('profili')
          .select('ore_ticket')
          .eq('id', user.id)
          .single()

        if (error) {
          console.error('Errore caricamento profilo:', error.message)
          return
        }

        setCanShowTicketHours(data?.ore_ticket === true)
      } catch (error) {
        console.error('Errore imprevisto caricamento profilo:', error)
      }
    }

    loadProfileSettings()
  }, [supabase])

 const toggleSection = async (
  section: keyof typeof openSections
) => {
  const updated = {
    ...openSections,
    [section]: !openSections[section],
  }

  setOpenSections(updated)

  await handleUpdate(
    'componenti_visibili',
    updated
  )
}

  const addFileRow = () => {
    setNewFiles((prev) => [...prev, { nome_file: '', link: '' }])
  }

  const removeFile = async (index: number) => {
    if (!ticketData) return

    const currentFiles = Array.isArray(ticketData.files_link)
      ? (ticketData.files_link as FileLink[])
      : []

    const updated = currentFiles.filter((_, i) => i !== index)
    await handleUpdate('files_link', updated)
  }

  const saveNewFiles = async () => {
    if (!ticketData) return

    const validFiles = newFiles.filter((f) => f.nome_file.trim() && f.link.trim())
    if (validFiles.length === 0) return

    const currentFiles = Array.isArray(ticketData.files_link)
      ? (ticketData.files_link as FileLink[])
      : []

    await handleUpdate('files_link', [...currentFiles, ...validFiles])
    setNewFiles([{ nome_file: '', link: '' }])
    setShowFileModal(false)
  }

  const getProgressColor = (percent: number) => {
    if (percent < 30) return 'bg-[#dbeafe]'
    if (percent < 70) return 'bg-[#4f8fd8]'
    return 'bg-[var(--cobalt-500)]'
  }

  const formatDisplayDate = (value?: string | null) => {
    if (!value) return '—'

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return value

    return date.toLocaleDateString('it-IT')
  }

  const isEsselunga = Boolean(
    clienti.find((c) => c.id === ticketData?.cliente_id)?.nome?.toLowerCase().includes('esselunga')
  )

  const isIncident = ticketData?.tipologia_ticket === 'Incident'

  const summaryCards = [
    ...(canShowTicketHours
      ? [
          {
            label: 'Numero di ore',
            value:
              tagHours !== null
                ? tagHours.toLocaleString('it-IT', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })
                : '—',
          },
        ]
      : []),
    {
      label: 'Ultimo Ping',
      value: formatDisplayDate(ticketData?.ultimo_ping),
      flash: 'ultimo_ping',
    },
  ]

const [isCall, setIsCall] = useState(false)
const [isVrbl, setIsVrbl] = useState(false)
const [isPing, setIsPing] = useState(false)
// A2: tag RILASCIO con ambiente; la nota diventa un evento del Calendario rilasci.
const [rilascio, setRilascio] = useState<AmbienteRilascio | ''>('')
  const toggleApplicativo = (app: string) => {
    const current = Array.isArray(ticketData?.applicativo) ? ticketData.applicativo : []
    const updated = current.includes(app)
      ? current.filter((a: string) => a !== app)
      : [...current, app]

    handleUpdate('applicativo', updated)
  }

  const addLogNote = async () => {
    if (!ticketData || !newLogNote.trim()) return

    const flags = [
      isCall ? 'CALL' : null,
      isVrbl ? 'VRBL' : null,
      isPing ? 'PING' : null,
      flagRilascio(rilascio),
    ]
      .filter(Boolean)
      .join('|')

const newEntry = `[${logDate}]${flags ? `[${flags}]` : ''} ${newLogNote.trim()}`

    const updatedLog = Array.isArray(ticketData.storia_ticket)
      ? [...ticketData.storia_ticket, newEntry]
      : [newEntry]

    updatedLog.sort((a, b) => {
      const dateA = a.match(/^\[(\d{4}-\d{2}-\d{2})\]/)?.[1] || ''
      const dateB = b.match(/^\[(\d{4}-\d{2}-\d{2})\]/)?.[1] || ''
      return dateA.localeCompare(dateB)
    })

    await handleUpdate('storia_ticket', updatedLog)
    setNewLogNote('')
    setIsCall(false)
    setIsVrbl(false)
    setIsPing(false)
    setRilascio('')
  }
  

  const removeLogNote = async (noteToRemove: string) => {
    if (!ticketData) return

    const updatedLog = Array.isArray(ticketData.storia_ticket)
      ? ticketData.storia_ticket.filter((entry: string) => entry !== noteToRemove)
      : []

    await handleUpdate('storia_ticket', updatedLog)
  }

  const handleDelete = async () => {
    const confirmed = await confirmDialog({
      title: 'Eliminare questo ticket?',
      message:
        'Il ticket sparirà da board, tabelle e calendario insieme alla sua storia. L’operazione non si può annullare.',
      confirmLabel: 'Elimina ticket',
      tone: 'danger',
    })
    if (!confirmed || !id) return

    try {
      setDeleting(true)

      // Il record può essere un'attività o un incident: cancelliamo da
      // entrambe le tabelle, quella sbagliata non trova nulla ed è un no-op.
      const [ticketDel, incidentDel] = await Promise.all([
        supabase.from('ticket').delete().eq('id', id),
        supabase.from('incident').delete().eq('id', id),
      ])

      if (ticketDel.error && incidentDel.error) throw ticketDel.error

      router.push('/tutti-i-ticket')
      router.refresh()
    } catch (error: any) {
      void alertDialog(`Errore durante l'eliminazione: ${error.message}`)
    } finally {
      setDeleting(false)
    }
  }

  /** Clic su [ID] nella storia: apre la sezione Task e chiede il focus sul task. */
  const apriTaskDaStoria = (codice: string) => {
    if (!openSections.task) void toggleSection('task')
    setTaskFocus({ codice, nonce: Date.now() })
  }

  /** Inserisce "[ID]" nella nota in corso, nella posizione del cursore. */
  const inserisciRiferimentoTask = (codice: string) => {
    if (!codice) return
    const token = `[${codice}]`
    const el = notaRef.current
    const inizio = el?.selectionStart ?? newLogNote.length
    const fine = el?.selectionEnd ?? newLogNote.length
    const prima = newLogNote.slice(0, inizio)
    const dopo = newLogNote.slice(fine)
    const spazioPrima = prima && !/\s$/.test(prima) ? ' ' : ''
    const spazioDopo = dopo && !/^\s/.test(dopo) ? ' ' : ''
    const testo = `${prima}${spazioPrima}${token}${spazioDopo}${dopo}`
    setNewLogNote(testo)

    const cursore = (prima + spazioPrima + token + spazioDopo).length
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(cursore, cursore)
    })
  }

  /** Trasforma i "[ID]" di task esistenti in link cliccabili. */
  const renderTestoConTask = (testo: string) => {
    if (codiciTask.length === 0) return testo

    const mappa = new Map(codiciTask.map((t) => [t.codice.toLowerCase(), t]))

    return testo.split(/(\[[^\]\n]+\])/g).map((parte, i) => {
      const match = parte.match(/^\[([^\]\n]+)\]$/)
      const task = match ? mappa.get(match[1].trim().toLowerCase()) : undefined

      if (!task) return <span key={i}>{parte}</span>

      return (
        <button
          key={i}
          type="button"
          onClick={() => apriTaskDaStoria(task.codice)}
          title={task.titolo ? `Apri task: ${task.titolo}` : 'Apri task'}
          className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] px-1.5 py-0.5 align-baseline font-mono text-[11px] font-bold text-[var(--ui-link)] hover:bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] hover:underline transition-colors"
        >
          <Link2 size={11} />
          {task.codice}
        </button>
      )
    })
  }

  if (loading || !ticketData) {
    return (
      <AppPage maxWidth="full">
        <div className="p-10 text-xs font-black text-gray-400 animate-pulse text-center uppercase tracking-widest">
          Inizializzazione...
        </div>
      </AppPage>
    )
  }

  return (
    <AppPage maxWidth="full">
      <div className="pb-20">
        <div className="flex flex-col gap-4 mb-8 xl:flex-row xl:items-center xl:justify-between">
          <button
            onClick={() => router.back()}
            className="group inline-flex items-center gap-3 text-gray-500 hover:text-[var(--ui-link)] transition-all font-black uppercase text-[11px] tracking-widest"
          >
            <div className="p-2.5 bg-white rounded-xl shadow-sm border border-gray-200 group-hover:border-[var(--ui-link)]/20">
              <ArrowLeft size={14} />
            </div>
            Torna alla Dashboard
          </button>

          <div className="flex flex-wrap items-center gap-3">
            <div className={`${ui.card} px-4 py-3 min-w-[180px]`} data-flash="in_lavorazione_ora">
              <button
                type="button"
                onClick={() => handleUpdate('in_lavorazione_ora', !ticketData.in_lavorazione_ora)}
                className="flex items-center gap-2 text-sm font-semibold text-left"
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    ticketData.in_lavorazione_ora ? 'bg-red-500 animate-pulse' : 'bg-gray-300'
                  }`}
                />
                <span
                  className={ticketData.in_lavorazione_ora ? 'text-red-500' : 'text-gray-500'}
                >
                  {ticketData.in_lavorazione_ora ? 'In Lavorazione' : 'Non attivo'}
                </span>
              </button>
            </div>

            <div className={`${ui.card} flex items-center gap-4 px-4 py-3`}>
              <div className="flex items-center gap-2 border-r border-gray-200 pr-4">
                <div
                  className={`w-2 h-2 rounded-full ${
                    saving ? 'bg-[var(--cobalt-500)] animate-pulse' : 'bg-emerald-500'
                  }`}
                />
                <span className="text-[11px] font-black uppercase text-gray-500 tracking-widest">
                  {saving ? 'Sincronizzazione...' : 'Dati salvati'}
                </span>
              </div>

              <span className="text-[11px] font-mono font-bold text-gray-300 tracking-widest">
                ID: {id?.toString().slice(0, 8)}
              </span>
            </div>

            <button
              onClick={handleDelete}
              disabled={deleting}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-red-200 bg-red-50 text-red-600 shadow-sm font-black uppercase text-[11px] tracking-widest transition-all hover:bg-red-100 disabled:opacity-50"
            >
              <Trash2 size={14} />
              {deleting ? 'Eliminazione...' : 'Elimina ticket'}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowVisibilityPanel((prev) => !prev)}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-gray-200 bg-white text-gray-600 shadow-sm font-black uppercase text-[11px] tracking-widest transition-all hover:bg-gray-50"
              >
                {showVisibilityPanel ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                Componenti
              </button>

              {showVisibilityPanel && (
                <div className="absolute right-0 top-full mt-2 w-64 rounded-xl border border-gray-200 bg-white shadow-xl p-3 z-50">
                  <div className="space-y-2">
                    {[
                      ['storiaAttivita', 'Storia attività'],
                      ['task', 'Task'],
                      ['noteTecniche', 'Note tecniche'],
                      ['noteImportanti', 'Note importanti'],
                      ['projectMetrics', 'Dettagli Ticket SN'],
                      ['gestioneHRM', 'Gestione HRM'],
                      ['mailThread', 'Mail thread'],
                      ['releasePipeline', 'Release pipeline'],
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleSection(key as keyof typeof openSections)}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-gray-50 text-sm"
                      >
                        <span className="text-gray-700 font-semibold">{label}</span>
                        <span
                          className={`w-2.5 h-2.5 rounded-full ${
                            openSections[key as keyof typeof openSections]
                              ? 'bg-emerald-500'
                              : 'bg-gray-300'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className={`${ui.card} p-8 lg:p-10 mb-2`}>
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_220px] gap-6 items-start">
            <div>
              <input
                type="text"
                value={ticketData.titolo || ''}
                data-flash="titolo"
                onChange={(e) => handleUpdate('titolo', e.target.value)}
                className="w-full bg-transparent rounded-xl text-3xl lg:text-4xl font-black tracking-tighter text-gray-900 outline-none px-2 py-2 focus:bg-gray-50"
                placeholder="Titolo del ticket..."
              />
            </div>

            <div className="space-y-3 self-start -mt-1 lg:-mt-2">
              <div className="flex items-center gap-2 rounded-lg" data-flash="n_tag link_tag">
                {ticketData.link_tag ? (
                  <a
                    href={ticketData.link_tag}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-between gap-2 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm font-semibold text-[var(--ui-link)] hover:bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] transition-all"
                  >
                    <span className="truncate">{ticketData.n_tag || '#0000'}</span>
                    <ExternalLink size={14} />
                  </a>
                ) : (
                  <div className="flex-1 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm font-semibold text-gray-500">
                    {ticketData.n_tag || '#0000'}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setShowTagEditor(true)}
                  className="p-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 transition-all"
                >
                  <Pencil size={14} />
                </button>
              </div>

              <div
                className="rounded-lg"
                data-flash="inc_figlio inc_figlio_link ticket_collegato ticket_collegato_link"
              >
                {(() => {
                  // Incident → mostra l'INC figlio; altri ticket → change collegata.
                  const collegato = isIncident
                    ? ticketData.inc_figlio
                    : ticketData.ticket_collegato
                  const collegatoLink = isIncident
                    ? ticketData.inc_figlio_link
                    : ticketData.ticket_collegato_link

                  if (!collegato) return null

                  return collegatoLink ? (
                    <a
                      href={collegatoLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-between gap-2 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm font-semibold text-[var(--ui-link)] hover:bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] transition-all"
                    >
                      <span className="truncate">{collegato}</span>
                      <ExternalLink size={14} />
                    </a>
                  ) : (
                    <div className="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm font-semibold text-gray-500">
                      {collegato}
                    </div>
                  )
                })()}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-6 pt-6">
            <div className={ui.metaBlock}>
              <span className={`${ui.label} flex items-center gap-1`}>
                <Layers size={10} /> Cliente
              </span>
              <select
                value={ticketData.cliente_id || ''}
                data-flash="cliente_id"
                onChange={(e) => handleUpdate('cliente_id', e.target.value)}
                className={ui.select}
              >
                {clienti.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>

            <div className={ui.metaBlock}>
              <span className={`${ui.label} flex items-center gap-1`}>
                <Star size={10} /> Priorità
              </span>
              <select
                value={ticketData.priorita || 'Media'}
                data-flash="priorita"
                onChange={(e) => handleUpdate('priorita', e.target.value)}
                className={`${ui.select} ${
                  ticketData.priorita === 'Urgente' ? 'text-red-500 border-red-200 bg-red-50' : ''
                }`}
              >
                {PRIORITA_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className={ui.metaBlock}>
              <span className={ui.label}>Stato</span>
              <select
                value={ticketData.stato || ''}
                data-flash="stato"
                onChange={(e) => handleStatoChange(e.target.value)}
                className={ui.select}
              >
                <option value="">Seleziona stato</option>
                {STATO_OPTIONS.map((stato) => (
                  <option key={stato} value={stato}>
                    {stato}
                  </option>
                ))}
              </select>
            </div>

            {/* La data di chiusura compare solo a ticket completato */}
            {isTicketCompletato && (
              <div className={ui.metaBlock}>
                <span className={`${ui.label} flex items-center gap-1 text-emerald-600`}>
                  <CheckCircle2 size={10} /> Data chiusura
                </span>
                <input
                  type="date"
                  value={
                    ticketData.data_chiusura_attivita
                      ? String(ticketData.data_chiusura_attivita).slice(0, 10)
                      : ''
                  }
                  data-flash="data_chiusura_attivita"
                  onChange={(e) =>
                    handleUpdate('data_chiusura_attivita', e.target.value)
                  }
                  className={`${ui.field} border-emerald-200 bg-emerald-50/60`}
                />
              </div>
            )}

            <div className={ui.metaBlock}>
              <span className={ui.label}>Tool</span>
              <select
                value={ticketData.tool || ''}
                data-flash="tool"
                onChange={(e) => handleUpdate('tool', e.target.value)}
                className={ui.select}
              >
                <option value="">Seleziona tool</option>
                {TOOL_LIST.map((tool) => (
                  <option key={tool} value={tool}>
                    {tool}
                  </option>
                ))}
              </select>
            </div>

            <div className={`${ui.metaBlock} xl:col-span-1 rounded-lg`} data-flash="percentuale_avanzamento">
              <div className="flex items-center justify-between">
                <span className={`${ui.label} text-[var(--ui-link)] flex items-center gap-1`}>
                  <Activity size={10} /> Avanzamento
                </span>
                <span className="text-[11px] font-black text-[var(--ui-link)] bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] px-2 py-1 rounded-md">
                  {ticketData.percentuale_avanzamento || 0}%
                </span>
              </div>

              <div className="relative w-full h-2 bg-gray-100 rounded-full overflow-hidden mt-1">
                <div
                  className={`absolute left-0 top-0 h-full transition-all duration-500 ${getProgressColor(
                    ticketData.percentuale_avanzamento || 0
                  )}`}
                  style={{ width: `${ticketData.percentuale_avanzamento || 0}%` }}
                />
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={ticketData.percentuale_avanzamento || 0}
                  onChange={(e) =>
                    handleUpdate('percentuale_avanzamento', parseInt(e.target.value, 10))
                  }
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                />
              </div>
            </div>

            <div className={ui.metaBlock}>
              <span className={`${ui.label} flex items-center gap-1`}>
                <User size={10} /> Assegnato
              </span>
              <select
                value={ticketData.assignee || ''}
                data-flash="assignee"
                onChange={(e) => handleUpdate('assignee', e.target.value)}
                className={ui.select}
              >
                <option value="">Non assegnato</option>
                {colleghi.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.nome_completo}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 grid-cols-9 gap-4 mb-2">
          {summaryCards.map((card) => (
            <div
              key={card.label}
              data-flash={'flash' in card ? card.flash : undefined}
              className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 shadow-sm"
            >
              <div className="text-[11px] font-black uppercase tracking-[0.14em] text-[#7a93b2] mb-1">
                {card.label}
              </div>

              <div className="text-sm lg:text-base font-black tracking-tight text-[var(--ui-link)] leading-none">
                {card.value}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
          <div className="lg:col-span-8 space-y-6">
            {openSections.storiaAttivita && (
              <div className={`${ui.card} overflow-hidden flex flex-col h-[650px]`} data-flash="storia_ticket">
                <div className="px-8 py-4 border-b border-gray-100 flex items-center gap-2 bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)]">
                  <MessageSquare size={16} className="text-[var(--ui-link)]" />
                  <span className="text-[11px] font-black uppercase text-[var(--ui-link)] tracking-widest">
                    Storia dell'attività
                  </span>
                </div>

                <div className="flex flex-1 flex-col min-h-0">
                  <div
                    ref={storiaScrollRef}
                    className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-8 text-[14px] leading-relaxed text-gray-700 space-y-5 bg-gray-50">
                    {(() => {
                      const grouped = groupLogsByMonth(ticketData.storia_ticket || [])
                      const sortedKeys = Object.keys(grouped).sort()

                      return sortedKeys.map((key) => {
                        const [year, month] = key.split('-')

                        return (
                          <div key={key} className="space-y-3">
                            <div className="text-[11px] font-black uppercase tracking-widest text-[var(--ui-link)]">
                              {MONTH_NAMES[parseInt(month, 10) - 1]} {year}
                            </div>

                            <ul className="space-y-2">
                              {grouped[key].map((note, i) => {
                               const daEmail = isNotaDaEmail(note)
                               // Nelle note dalle email il nome del thread sta tra quadre:
                               // non va scambiato per un flag CALL/VRBL/PING.
                               const flagsMatch = daEmail ? null : note.match(/\[(.*?)\]/g)

                                const flagsText = flagsMatch?.find((item) =>
                                  item.includes('CALL') || item.includes('VRBL') || item.includes('PING') || item.includes('RIL-')
                                ) || ''
                                const ambienteRil = daEmail ? null : (() => {
                                  if (flagsText.includes('RIL-PROD')) return 'PROD' as const
                                  if (flagsText.includes('RIL-COLL')) return 'COLLAUDO' as const
                                  if (flagsText.includes('RIL-SVIL')) return 'SVIL' as const
                                  return null
                                })()

                                const hasCall = flagsText.includes('CALL')
                                const hasVrbl = flagsText.includes('VRBL')
                                const hasPing = flagsText.includes('PING')

                                const cleanNote = senzaMarcatoreEmail(
                                  note.replace(new RegExp(FLAG_STORIA_RE.source, 'g'), '')
                                ).trim()
                                const dateText = cleanNote.split(' ')[0]
                                const bodyText = cleanNote.replace(dateText, '').trim()
                                const rawLog = ((ticketData.storia_ticket || []) as string[]).find(
                                  (entry: string) => {
                                    const match = entry.match(/^\[(\d{4})-(\d{2})-(\d{2})\]/)
                                    if (!match) return false

                                    const [, , logMonth, day] = match
                                    const formatted = `${day}/${logMonth} ${entry
                                      .replace(match[0], '')
                                      .trim()}`
                                    return formatted === note
                                  }
                                )

                                return (
                                 <li key={`${key}-${i}`} className="flex items-start gap-4 rounded-lg px-4 py-3">
                                    {/* COLONNA DATA */}
                                    <div className="w-[70px] shrink-0">
                                      <div className="text-sm text-gray-400 font-semibold">
                                        {dateText}
                                      </div>

                                      <div className="flex gap-1 mt-1 text-[var(--ui-link)]">
                                        {hasCall && <Phone size={14} />}
                                        {hasVrbl && <FileText size={14} className="text-red-500" />}
                                        {hasPing && <Mail size={14} className="text-emerald-500" />}
                                        {ambienteRil && (
                                          <span
                                            className="inline-flex items-center gap-0.5 text-[var(--ui-link)]"
                                            title={`Rilascio in ${AMBIENTI_RILASCIO.find((a) => a.id === ambienteRil)?.nome}: compare nel Calendario rilasci`}
                                          >
                                            <Rocket size={14} aria-hidden />
                                            <span className="font-mono text-[11px] uppercase">
                                              {AMBIENTI_RILASCIO.find((a) => a.id === ambienteRil)?.breve}
                                            </span>
                                          </span>
                                        )}
                                        {daEmail && <IconeNotaEmail />}
                                      </div>
                                    </div>

                                    {/* TESTO */}
                                    <div className="flex-1 text-sm text-gray-700 whitespace-pre-wrap">
                                      {daEmail ? <NotaEmailView testo={bodyText} /> : renderTestoConTask(bodyText)}
                                    </div>

                                    {!daEmail && rawLog && (
                                      <select
                                        aria-label={`Tag rilascio della nota del ${dateText}`}
                                        title="Segna la nota come rilascio: compare nel Calendario rilasci"
                                        value={ambienteRil ?? ''}
                                        onChange={(e) => {
                                          const valore = (e.target.value || null) as AmbienteRilascio | null
                                          const aggiornata = ((ticketData.storia_ticket || []) as string[]).map(
                                            (voce) => (voce === rawLog ? conTagRilascio(voce, valore) : voce)
                                          )
                                          handleUpdate('storia_ticket', aggiornata)
                                        }}
                                        className="h-7 shrink-0 rounded-full border border-[var(--ui-field-border)] bg-transparent px-2 text-[11px] text-[var(--ui-fg-2)]"
                                      >
                                        <option value="">Non è un rilascio</option>
                                        {AMBIENTI_RILASCIO.map((a) => (
                                          <option key={a.id} value={a.id}>
                                            Rilascio {a.breve}
                                          </option>
                                        ))}
                                      </select>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => rawLog && removeLogNote(rawLog)}
                                      className="shrink-0 text-red-500 text-xs font-black hover:text-red-600"
                                    >
                                      ✕
                                    </button>
                                  </li>
                                )
                              })}
                            </ul>
                          </div>
                        )
                      })
                    })()}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-[1fr_160px] gap-3 px-6 py-3 bg-white border-t border-gray-100 items-start">
  
                    {/* TEXTAREA */}
                    <textarea
                      ref={notaRef}
                      value={newLogNote}
                      onChange={(e) => setNewLogNote(e.target.value)}
                      placeholder="Aggiungi nota..."
                      className={`${ui.textarea} py-2 text-sm`}
                      rows={4}
                    />

                    {/* COLONNA DESTRA */}
                    <div className="flex flex-col gap-3">

  {/* DATA */}
  <input
    type="date"
    value={logDate}
    onChange={(e) => setLogDate(e.target.value)}
    className={`${ui.field} py-2 text-xs`}
  />

  {/* CHIP */}
  <div className="flex gap-2">

    <button
      type="button"
      onClick={() => setIsCall(!isCall)}
      className={`px-2 py-1 rounded-full text-[11px] font-black uppercase tracking-widest border transition-all ${
        isCall
          ? 'bg-[var(--cobalt-500)] text-[var(--paper-100)] border-[var(--ui-link)]'
          : 'bg-white text-gray-400 border-gray-200'
      }`}
    >
      CALL
    </button>

    <button
      type="button"
      onClick={() => setIsVrbl(!isVrbl)}
      className={`px-2 py-1 rounded-full text-[11px] font-black uppercase tracking-widest border transition-all ${
        isVrbl
          ? 'bg-[var(--cobalt-500)] text-[var(--paper-100)] border-[var(--ui-link)]'
          : 'bg-white text-gray-400 border-gray-200'
      }`}
    >
      VRBL
    </button>
    <button
      type="button"
      onClick={() => setIsPing(!isPing)}
      className={`px-2 py-1 rounded-full text-[11px] font-black uppercase tracking-widest border transition-all ${
        isPing
          ? 'bg-[var(--cobalt-500)] text-[var(--paper-100)] border-[var(--ui-link)]'
          : 'bg-white text-gray-400 border-gray-200'
      }`}
    >
      PING
    </button>

    <label className="sr-only" htmlFor="nota-rilascio">Rilascio</label>
    <select
      id="nota-rilascio"
      value={rilascio}
      onChange={(e) => setRilascio(e.target.value as AmbienteRilascio | '')}
      className={`h-[26px] rounded-full border px-2 text-[11px] font-black uppercase tracking-widest ${
        rilascio
          ? 'bg-[var(--cobalt-500)] text-[var(--paper-100)] border-[var(--ui-link)]'
          : 'bg-white text-gray-400 border-gray-200'
      }`}
      title="La nota con questo tag compare nel Calendario rilasci"
    >
      <option value="">Rilascio</option>
      {AMBIENTI_RILASCIO.map((a) => (
        <option key={a.id} value={a.id}>
          Rilascio {a.breve}
        </option>
      ))}
    </select>
  </div>



  {/* COLLEGA TASK */}
  {codiciTask.length > 0 && (
    <select
      value=""
      onChange={(e) => inserisciRiferimentoTask(e.target.value)}
      className={`${ui.select} py-2 text-xs`}
      title="Inserisce [ID TASK] nella nota"
    >
      <option value="">+ Collega task</option>
      {codiciTask.map((t) => (
        <option key={t.codice} value={t.codice}>
          {t.codice}
          {t.titolo ? ` — ${t.titolo}` : ''}
        </option>
      ))}
    </select>
  )}

  {/* BUTTON */}
  <button
    onClick={addLogNote}
    className="w-full px-4 py-2 rounded-md bg-[var(--cobalt-500)] text-[var(--paper-100)] text-[11px] font-black uppercase tracking-widest hover:bg-[var(--cobalt-600)] transition-all shadow-sm"
  >
    Aggiungi
  </button>

</div>
                  </div>
                </div>
              </div>
            )}


<TicketTasks
              ticketId={String(id)}
              ticketData={ticketData}
              onUpdate={handleUpdate}
              isEsselunga={isEsselunga}
              applicativiOptions={applicativiOptions}
              clienti={clienti}
              colleghi={colleghi}
              open={openSections.task}
              onToggle={() => toggleSection('task')}
              focusRequest={taskFocus}
            />

            {openSections.noteTecniche && (
              <div className={`${ui.card} overflow-hidden flex flex-col h-[400px]`}>
                <textarea
                  value={ticketData.note || ''}
                  data-flash="note"
                  onChange={(e) => handleUpdate('note', e.target.value)}
                  placeholder="Dettagli tecnici..."
                  className="flex-1 p-8 text-[15px] leading-relaxed outline-none resize-none bg-white text-gray-600"
                />
              </div>
            )}
          </div>

          <div className="lg:col-span-4 space-y-8">
            {/* Resoconto AI delle email in cui compare il tag del ticket */}
            <TicketEmailSummary ticketId={String(id)} nTag={ticketData.n_tag} />
            <TicketEmailNotesSync
              ticketId={String(id)}
              nTag={ticketData.n_tag}
              onStoria={aggiornaStoriaDaEmail}
            />

            <div className="space-y-4">
              <div className="flex flex-wrap gap-3">
                {Array.isArray(ticketData.files_link) &&
                  ticketData.files_link.map((file: FileLink, idx: number) => (
                    <div
                      key={idx}
                      className="flex items-center gap-3 px-4 py-2 bg-white border border-gray-200 rounded-lg shadow-sm hover:border-gray-300 transition-all group"
                    >
                      <ExternalLink size={14} className="text-[var(--ui-link)]" />
                      <a
                        href={file.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-semibold text-gray-700 hover:underline"
                      >
                        {file.nome_file}
                      </a>
                      <button
                        type="button"
                        onClick={() => removeFile(idx)}
                        className="ml-2 text-red-400 hover:text-red-600 transition-colors"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}

                <button
                  type="button"
                  onClick={() => setShowFileModal(true)}
                  className="w-12 h-12 flex items-center justify-center rounded-xl border-2 border-dashed border-gray-300 text-gray-400 hover:border-[var(--ui-link)] hover:text-[var(--ui-link)] hover:bg-blue-50 transition-all"
                >
                  <span className="text-2xl font-light">+</span>
                </button>
              </div>
            </div>

            {showFileModal && (
              <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
                <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto bg-white rounded-2xl shadow-2xl p-8 space-y-6">
                  <div className="flex justify-between items-center">
                    <h3 className="text-sm font-black uppercase tracking-widest text-[var(--ui-link)]">
                      Aggiungi Documenti
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowFileModal(false)}
                      className="text-gray-400 hover:text-gray-600"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="max-h-[40vh] overflow-y-auto space-y-4 pr-2">
                    {newFiles.map((f, i) => (
                      <div
                        key={i}
                        className="grid grid-cols-2 gap-4 p-4 bg-gray-50 rounded-xl border border-gray-100"
                      >
                        <div className="space-y-1">
                          <label className={ui.label}>Nome File</label>
                          <input
                            type="text"
                            value={f.nome_file}
                            onChange={(e) => {
                              setNewFiles((prev) =>
                                prev.map((item, index) =>
                                  index === i ? { ...item, nome_file: e.target.value } : item
                                )
                              )
                            }}
                            className={ui.field}
                            placeholder="es. Brief Progetto"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className={ui.label}>Link File</label>
                          <input
                            type="url"
                            value={f.link}
                            onChange={(e) => {
                              setNewFiles((prev) =>
                                prev.map((item, index) =>
                                  index === i ? { ...item, link: e.target.value } : item
                                )
                              )
                            }}
                            className={ui.field}
                            placeholder="https://..."
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={addFileRow}
                    className="w-full py-3 border-2 border-dashed border-gray-200 rounded-xl text-[11px] font-black uppercase tracking-widest text-gray-400 hover:bg-gray-50 transition-all"
                  >
                    + Aggiungi un altro documento
                  </button>

                  <div className="flex justify-end gap-3 pt-4">
                    <button
                      type="button"
                      onClick={() => {
                        setShowFileModal(false)
                        setNewFiles([{ nome_file: '', link: '' }])
                      }}
                      className="px-6 py-2 text-xs font-black uppercase text-gray-400"
                    >
                      Annulla
                    </button>
                    <button
                      type="button"
                      onClick={saveNewFiles}
                      className="px-8 py-3 bg-[var(--cobalt-500)] text-[var(--paper-100)] rounded-xl text-xs font-black uppercase tracking-widest hover:bg-[var(--cobalt-600)] shadow-lg shadow-blue-900/20"
                    >
                      Salva Documenti
                    </button>
                  </div>
                </div>
              </div>
            )}

            {openSections.noteImportanti && (
              <div className={ui.card}>
                <button
                  type="button"
                  onClick={() => toggleSection('noteImportanti')}
                  className="w-full p-6 flex items-center justify-between text-left"
                >
                  <SectionLabel className="flex items-center gap-1 text-[var(--ui-link)]">
                    <TriangleAlert size={10} />
                    Note importanti
                  </SectionLabel>

                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                      {saving ? 'Salvataggio...' : 'Salvato'}
                    </span>
                    {openSections.noteImportanti ? (
                      <ChevronUp size={16} />
                    ) : (
                      <ChevronDown size={16} />
                    )}
                  </div>
                </button>

                {openSections.noteImportanti && (
                  <div className="px-6 pb-6">
                    <PrimaryTextarea
                      value={ticketData.note_importanti || ''}
                      data-flash="note_importanti"
                      onChange={(e) => handleUpdate('note_importanti', e.target.value)}
                      placeholder="Inserisci note importanti..."
                      rows={4}
                      className="bg-amber-50 border-amber-200 text-gray-800"
                    />
                  </div>
                )}
              </div>
            )}

            {isEsselunga && openSections.projectMetrics && (
              <div className={ui.card}>
                <button
                  type="button"
                  onClick={() => toggleSection('projectMetrics')}
                  className="w-full p-8 flex items-center justify-between text-left"
                >
                  <h3 className={`${ui.sectionTitle} border-b-0 pb-0`}>Dettagli Ticket SN</h3>
                  {openSections.projectMetrics ? (
                    <ChevronUp size={16} />
                  ) : (
                    <ChevronDown size={16} />
                  )}
                </button>

                {openSections.projectMetrics && (
                  <div className="px-8 pb-8 space-y-8">
                    <div className="flex flex-col gap-3">
                      <span className={ui.label}>Applicativo</span>

                      <div className="flex flex-wrap gap-2 rounded-lg" data-flash="applicativo">
                        {applicativiOptions.map((app) => {
                          const active = Array.isArray(ticketData.applicativo)
                            ? ticketData.applicativo.includes(app)
                            : false

                          return (
                            <button
                              key={app}
                              type="button"
                              onClick={() => toggleApplicativo(app)}
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase border transition-all ${
                                active
                                  ? 'bg-[var(--cobalt-500)] text-[var(--paper-100)] border-[var(--ui-link)] shadow-sm'
                                  : 'bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] text-[var(--ui-link)] border-[var(--border)] hover:bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)]'
                              }`}
                            >
                              {app}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {/* Eventi e parametri: solo per gli incident */}
                    {isIncident && (
                      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                        <div className="space-y-2">
                          <label className={ui.label}>Evento/i</label>
                          <input
                            value={
                              Array.isArray(ticketData.eventi)
                                ? ticketData.eventi.join(', ')
                                : ticketData.eventi || ''
                            }
                            onChange={(e) =>
                              handleUpdate(
                                'eventi',
                                e.target.value
                                  .split(',')
                                  .map((v) => v.trim())
                                  .filter(Boolean)
                              )
                            }
                            className={ui.field}
                            placeholder="purchase, add_to_cart"
                          />
                        </div>

                        <div className="space-y-2">
                          <label className={ui.label}>Parametro/i intaccato/i</label>
                          <input
                            value={
                              Array.isArray(ticketData.parametri)
                                ? ticketData.parametri.join(', ')
                                : ticketData.parametri || ''
                            }
                            onChange={(e) =>
                              handleUpdate(
                                'parametri',
                                e.target.value
                                  .split(',')
                                  .map((v) => v.trim())
                                  .filter(Boolean)
                              )
                            }
                            className={ui.field}
                            placeholder="transaction_id, value, quantity"
                          />
                        </div>

                        <div className="space-y-2">
                          <label className={ui.label}>N° INC Figlio</label>
                          <input
                            value={ticketData.inc_figlio || ''}
                            data-flash="inc_figlio"
                            onChange={(e) =>
                              handleUpdate('inc_figlio', e.target.value)
                            }
                            className={ui.field}
                            placeholder="INC0000000"
                          />
                        </div>

                        <div className="space-y-2">
                          <label className={ui.label}>Link INC Figlio</label>
                          <input
                            value={ticketData.inc_figlio_link || ''}
                            data-flash="inc_figlio_link"
                            onChange={(e) =>
                              handleUpdate('inc_figlio_link', e.target.value)
                            }
                            className={ui.field}
                            placeholder="https://..."
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <label className={ui.label}>Story ID</label>
                        <input
                          value={ticketData.numero_storia || ''}
                          data-flash="numero_storia"
                          onChange={(e) => handleUpdate('numero_storia', e.target.value)}
                          className={ui.field}
                          placeholder="#0000"
                        />
                      </div>

                      <div className="space-y-2">
                        <label className={ui.label}>Slot Sprint</label>
                        <select
                          value={ticketData.sprint || ''}
                          data-flash="sprint"
                          onChange={(e) => handleUpdate('sprint', e.target.value)}
                          className={ui.select}
                        >
                          <option value="">Nessuno</option>
                          {SPRINT_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className={ui.label}>Tipo attività</label>
                      {isIncident ? (
                        // Per un incident il tipo è fisso: "Incident".
                        <div className={`${ui.field} flex items-center bg-gray-50 font-bold text-gray-600`}>
                          Incident
                        </div>
                      ) : (
                        <select
                          value={ticketData.tipo_di_attivita || ''}
                          data-flash="tipo_di_attivita"
                          onChange={(e) => handleUpdate('tipo_di_attivita', e.target.value)}
                          className={ui.select}
                        >
                          <option value="">Seleziona tipo</option>
                          {TIPO_ATTIVITA_OPTIONS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {openSections.gestioneHRM && (
              <div className={ui.card}>
                <button
                  type="button"
                  onClick={() => toggleSection('gestioneHRM')}
                  className="w-full p-8 flex items-center justify-between text-left"
                >
                  <h3 className={`${ui.sectionTitle} border-b-0 pb-0`}>Gestione HRM</h3>
                  {openSections.gestioneHRM ? (
                    <ChevronUp size={16} />
                  ) : (
                    <ChevronDown size={16} />
                  )}
                </button>

                {openSections.gestioneHRM && (
                  <div className="px-8 pb-8 space-y-8">
                    <div className="space-y-2">
                      <label className={`${ui.label} flex items-center gap-1`}>
                        <CalendarRange size={10} />
                        Voce calendario
                      </label>
                      <input
                        value={ticketData.voce_calendario || ''}
                        data-flash="voce_calendario"
                        onChange={(e) => handleUpdate('voce_calendario', e.target.value)}
                        className={ui.field}
                        placeholder="Voce usata per il conteggio ore"
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-4 items-end">
                      <div className="space-y-2">
                        <label className={ui.label}>Numero di ore</label>
                        <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] px-4 py-4">
                          <div>
                            <div className="text-[11px] font-black uppercase tracking-[0.14em] text-[#7a93b2]">
                              Totale attività
                            </div>
                            <div className="mt-1 text-2xl font-black tracking-tight text-[var(--ui-link)]">
                              {tagHours !== null
                                ? tagHours.toLocaleString('it-IT', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })
                                : '—'}
                            </div>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          handleUpdate('pin_ore_in_header', !ticketData.pin_ore_in_header)
                        }
                        className={`inline-flex items-center gap-2 px-4 py-3 rounded-xl border text-[11px] font-black uppercase tracking-widest transition-all ${
                          ticketData.pin_ore_in_header
                            ? 'bg-[var(--cobalt-500)] text-[var(--paper-100)] border-[var(--ui-link)] shadow-sm'
                            : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        <Pin size={14} />
                        {ticketData.pin_ore_in_header ? 'Pinned in alto' : 'Pin in alto'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {openSections.mailThread && (
              <MailThread ticketData={ticketData} onUpdate={handleUpdate} saving={saving} />
            )}

            {openSections.releasePipeline && (
              <ReleasePipeline ticketData={ticketData} onUpdate={handleUpdate} />
            )}
          </div>
        </div>

        {showTagEditor && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
            <div className="max-h-[90vh] w-full max-w-md overflow-y-auto bg-white rounded-2xl shadow-xl border border-gray-200 p-6 space-y-5">
              <h3 className="text-sm font-black uppercase tracking-widest text-[var(--ui-link)]">
                Modifica Ticket
              </h3>

              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-400">
                    {isIncident ? 'Numero Incident' : 'Numero Tag'}
                  </label>
                  <input
                    type="text"
                    value={tempTag}
                    onChange={(e) => setTempTag(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm font-semibold outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/20"
                    placeholder="#0000"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-400">
                    {isIncident ? 'Link Incident' : 'Link Ticket'}
                  </label>
                  <input
                    type="url"
                    value={tempLink}
                    onChange={(e) => setTempLink(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm font-medium outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/20"
                    placeholder="https://..."
                  />
                </div>

                <div className="pt-2 border-t border-gray-100" />

                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-400">
                    {isIncident ? 'Incident Figlio' : 'Change collegata'}
                  </label>
                  <input
                    type="text"
                    value={tempTicketCollegato}
                    onChange={(e) => setTempTicketCollegato(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm font-semibold outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/20"
                    placeholder="es. TAG0123456"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-400">
                    {isIncident ? 'Link Incident Figlio' : 'Link Change collegata'}
                  </label>
                  <input
                    type="url"
                    value={tempTicketCollegatoLink}
                    onChange={(e) => setTempTicketCollegatoLink(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm font-medium outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/20"
                    placeholder="https://..."
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTagEditor(false)}
                  className="px-4 py-2 text-xs font-black uppercase text-gray-500 hover:text-gray-700"
                >
                  Annulla
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await handleUpdate('n_tag', tempTag)
                    await handleUpdate('link_tag', tempLink)
                    if (isIncident) {
                      await handleUpdate('inc_figlio', tempTicketCollegato)
                      await handleUpdate('inc_figlio_link', tempTicketCollegatoLink)
                    } else {
                      await handleUpdate('ticket_collegato', tempTicketCollegato)
                      await handleUpdate(
                        'ticket_collegato_link',
                        tempTicketCollegatoLink
                      )
                    }
                    setShowTagEditor(false)
                  }}
                  className="px-4 py-2 rounded-lg bg-[var(--cobalt-500)] text-[var(--paper-100)] text-xs font-black uppercase tracking-widest hover:bg-[var(--cobalt-600)]"
                >
                  Salva
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppPage>
  )
}
