import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { GoogleGenAI } from '@google/genai'
import {
  getRowThreadKey,
  groupRowsIntoThreads,
  isThreadLinkRow,
  stripOutlookPrefixes,
  type MailThreadRow,
  type ThreadGroup,
} from '@/lib/mail-thread-utils'

/**
 * Solo lato server (usa cookies() e la chiave Gemini).
 *
 * Funzioni server condivise dalle API AI sulle email di un ticket
 * (resoconto e note nella storia). Tutto passa dalla sessione dell'utente:
 * niente chiave di servizio, quindi valgono le regole RLS.
 */

const RUOLI_AMMESSI = new Set(['DIPENDENTE', 'HR_ADMIN', 'TECNICO'])
export const COLONNE_MAIL =
  'id, n_tag, topic, subject, contenuto, data_invio, created_at, received_at, sent_at, from_email, direction, emails, tread, linked_manually, link_status'
const MAX_RIGHE = 1000

export type Origine = 'manuale' | 'collegato' | 'citato'

export const ETICHETTA_ORIGINE: Record<Origine, string> = {
  manuale: 'collegato a mano al ticket',
  collegato: 'collegato al ticket',
  citato: "il tag compare nell'oggetto o nel corpo",
}

export type TicketBase = { id: string; n_tag: string | null; titolo: string | null }

type ContestoOk = {
  ok: true
  supabase: SupabaseClient
  userId: string
  ticket: TicketBase & Record<string, unknown>
}

function logErrore(contesto: string, error: { message?: string; code?: string; details?: string }) {
  console.error(`Email del ticket, ${contesto}:`, {
    message: error.message,
    code: error.code,
    details: error.details,
  })
}

/**
 * Sessione → profilo e ruolo → ticket letto con i permessi dell'utente.
 * Restituisce il contesto o la risposta di errore da inviare.
 */
export async function contestoTicket(
  ticketId: string,
  colonneTicket = 'id, n_tag, titolo'
): Promise<ContestoOk | { ok: false; response: NextResponse }> {
  const errore = (message: string, status: number) => ({
    ok: false as const,
    response: NextResponse.json({ ok: false, message }, { status }),
  })

  if (!ticketId) return errore('Manca il ticket.', 400)

  const utente = await contestoUtenteEmail()
  if (!utente.ok) return utente
  const { supabase, userId } = utente

  const { data: ticket, error: ticketError } = await supabase
    .from('ticket')
    .select(colonneTicket)
    .eq('id', ticketId)
    .maybeSingle()

  if (ticketError) {
    logErrore('errore ticket', ticketError)
    return errore('Non riesco a leggere il ticket.', 500)
  }

  if (!ticket) return errore('Ticket non trovato.', 404)

  return {
    ok: true,
    supabase,
    userId,
    ticket: ticket as unknown as TicketBase & Record<string, unknown>,
  }
}

/**
 * Sessione → profilo e ruolo, senza ticket: per le API AI che leggono le
 * email con i permessi dell'utente (RLS), come il riepilogo per topic.
 */
export async function contestoUtenteEmail(): Promise<
  { ok: true; supabase: SupabaseClient; userId: string } | { ok: false; response: NextResponse }
> {
  const errore = (message: string, status: number) => ({
    ok: false as const,
    response: NextResponse.json({ ok: false, message }, { status }),
  })

  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
          } catch {
            // Il refresh dei cookie può fallire in una route: va bene.
          }
        },
      },
    }
  )

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) return errore('Utente non autenticato.', 401)

  const { data: profilo, error: profiloError } = await supabase
    .from('profili')
    .select('id, ruolo')
    .eq('id', user.id)
    .maybeSingle()

  if (profiloError) {
    logErrore('errore profilo', profiloError)
    return errore('Non riesco a leggere il tuo profilo.', 500)
  }

  if (!profilo || !RUOLI_AMMESSI.has(String(profilo.ruolo ?? '').toUpperCase())) {
    return errore('Il tuo profilo non ha i permessi per leggere le email dei ticket.', 403)
  }

  return { ok: true, supabase: supabase as unknown as SupabaseClient, userId: user.id }
}

function citaTag(row: MailThreadRow, tag: string) {
  const t = tag.toLowerCase()
  const testi: (string | null | undefined)[] = [row.subject, row.topic, row.contenuto]
  if (Array.isArray(row.emails)) {
    for (const e of row.emails) testi.push(e?.subject, e?.text, e?.body_preview)
  }
  return testi.some((x) => (x || '').toLowerCase().includes(t))
}

function origineThread(thread: ThreadGroup, tag: string): Origine {
  const delTicket = thread.rows.filter((r) => String(r.n_tag || '') === tag)
  if (delTicket.some((r) => isThreadLinkRow(r))) return 'manuale'
  if (delTicket.length > 0) return 'collegato'
  return 'citato'
}

export type ThreadDelTicket = { thread: ThreadGroup; origine: Origine }

/**
 * Thread del ticket:
 * - collegati (n_tag), compresi quelli inseriti a mano, con tutte le loro
 *   email anche se stanno sotto altri ticket o sotto nessuno;
 * - in cui il tag compare nell'oggetto o nel corpo di una mail.
 * `parziale` è true se una delle ricerche secondarie non è riuscita.
 */
export async function raccogliThreadDelTicket(
  supabase: SupabaseClient,
  tag: string
): Promise<{ ok: true; threads: ThreadDelTicket[]; parziale: boolean } | { ok: false; timeout: boolean }> {
  const { data: collegate, error: erroreCollegate } = await supabase
    .from('mail_threads')
    .select(COLONNE_MAIL)
    .eq('n_tag', tag)
    .limit(MAX_RIGHE)

  if (erroreCollegate) {
    logErrore('errore thread collegati', erroreCollegate)
    return { ok: false, timeout: erroreCollegate.code === '57014' }
  }

  const righeCollegate = (collegate ?? []) as MailThreadRow[]
  const tagSicuro = tag.replace(/[^A-Za-z0-9_.\-/]/g, '')
  let parziale = false

  let righeCitazioni: MailThreadRow[] = []
  if (tagSicuro.length >= 3) {
    const { data, error } = await supabase
      .from('mail_threads')
      .select(COLONNE_MAIL)
      .or(`subject.ilike.%${tagSicuro}%,topic.ilike.%${tagSicuro}%,contenuto.ilike.%${tagSicuro}%`)
      .order('created_at', { ascending: false })
      .limit(MAX_RIGHE)

    if (error) {
      logErrore('errore ricerca citazioni', error)
      parziale = true
    } else {
      righeCitazioni = ((data ?? []) as MailThreadRow[]).filter((r) => citaTag(r, tagSicuro))
    }
  }

  const chiaviCollegate = new Set(righeCollegate.map(getRowThreadKey))
  const token = Array.from(
    new Set(
      righeCollegate
        .map((r) => stripOutlookPrefixes(r.topic || r.subject || r.tread?.nome_thread || ''))
        .flatMap((nome) => nome.match(/[A-Za-z0-9]{4,}/g) || [])
    )
  )
    .sort((a, b) => b.length - a.length)
    .slice(0, 10)

  let righeStessoThread: MailThreadRow[] = []
  if (token.length > 0) {
    const { data, error } = await supabase
      .from('mail_threads')
      .select(COLONNE_MAIL)
      .or(token.flatMap((t) => [`topic.ilike.%${t}%`, `subject.ilike.%${t}%`]).join(','))
      .limit(MAX_RIGHE)

    if (error) {
      logErrore('errore righe dello stesso thread', error)
      parziale = true
    } else {
      righeStessoThread = ((data ?? []) as MailThreadRow[]).filter((r) =>
        chiaviCollegate.has(getRowThreadKey(r))
      )
    }
  }

  const perId = new Map<string, MailThreadRow>()
  for (const r of [...righeCollegate, ...righeCitazioni, ...righeStessoThread]) perId.set(r.id, r)

  const threads = groupRowsIntoThreads(Array.from(perId.values()))
    .map((thread) => ({ thread, origine: origineThread(thread, tag) }))
    .filter(({ thread }) => thread.emails.length > 0 || thread.notes.length > 0)

  return { ok: true, threads, parziale }
}

/** Chiamata al modello con un modello di riserva. */
export async function chiediAlModello(
  prompt: string,
  opzioni: { json?: boolean } = {}
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('GEMINI_API_KEY non configurata')

  const ai = new GoogleGenAI({ apiKey })
  const config = opzioni.json ? { responseMimeType: 'application/json' } : undefined

  try {
    const res = await ai.models.generateContent({ model: 'gemini-2.5-flash', contents: prompt, config })
    return res.text?.trim() || ''
  } catch (primo) {
    console.error('Errore Gemini 2.5 Flash:', primo)
    const res = await ai.models.generateContent({ model: 'gemini-2.5-flash-lite', contents: prompt, config })
    return res.text?.trim() || ''
  }
}

/**
 * Testo nuovo di un'email: si ferma dove inizia la parte citata dei
 * messaggi precedenti (righe con ">", "Da:/From:", "Il ... ha scritto:",
 * "-----Original Message-----"), così ogni email conta una volta sola.
 */
export function testoSenzaCitazioni(testo: string): string {
  const righe = testo.replace(/\r\n/g, '\n').split('\n')
  const inizioCitazione = righe.findIndex((r, i) => {
    const t = r.trim()
    if (i === 0) return false
    return (
      t.startsWith('>') ||
      /^-{2,}\s*(original message|messaggio originale)/i.test(t) ||
      /^(da|from|inviato|sent|a|to|oggetto|subject)\s*:/i.test(t) && /^(da|from)\s*:/i.test(t) ||
      /^(il|on)\s.+(ha scritto|wrote)\s*:?$/i.test(t)
    )
  })
  const nuove = inizioCitazione > 0 ? righe.slice(0, inizioCitazione) : righe
  return nuove.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}
