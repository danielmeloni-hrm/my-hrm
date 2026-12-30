import { createHash } from 'crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { getStoredEmailText } from '@/lib/mail-thread-utils'
import {
  chiediAlModello,
  contestoTicket,
  raccogliThreadDelTicket,
  testoSenzaCitazioni,
} from '@/lib/ticket-mail-server'
import {
  codiciEmailInStoria,
  compattaStoria,
  nomeThreadPulito,
  type NotaEmail,
} from '@/lib/storia-ticket'

/**
 * Note importanti dalle email → storia del ticket.
 *
 * Prende le email dei thread del ticket (collegati, anche a mano, e quelle
 * con il tag nell'oggetto o nel corpo) non ancora analizzate, chiede al
 * modello le poche informazioni da ricordare e le aggiunge a storia_ticket
 * come voci "[AAAA-MM-GG][MAILAI:codici] [Nome thread] testo". Le note dello
 * stesso thread e dello stesso giorno finiscono nella stessa voce. I codici
 * identificano le email di origine: la stessa email non produce mai due note.
 *
 * Sessione, ruolo e permessi: vedi contestoTicket(). La scrittura avviene
 * con la sessione dell'utente, quindi vale la RLS di ticket.
 */

export const runtime = 'nodejs'

const GIORNI_PRIMA_ANALISI = 60
const MAX_EMAIL_PER_ANALISI = 25
const MAX_CARATTERI_EMAIL = 1500
const MAX_LUNGHEZZA_NOTA = 240

type EmailCandidata = {
  codice: string
  data: string
  direzione: string
  mittente: string
  oggetto: string
  thread: string
  testo: string
}

function codiceEmail(uniqueId: string) {
  return createHash('sha1').update(uniqueId).digest('hex').slice(0, 10)
}

/** Data AAAA-MM-GG nel fuso italiano. */
function giornoItaliano(iso: string) {
  return new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' })
}

const uguali = (a: string[], b: string[]) =>
  a.length === b.length && a.every((v, i) => v === b[i])

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const ticketId =
    typeof body?.ticketId === 'string' || typeof body?.ticketId === 'number'
      ? String(body.ticketId)
      : ''
  const dopoRichiesto = typeof body?.dopo === 'string' ? new Date(body.dopo) : null

  const ctx = await contestoTicket(ticketId, 'id, n_tag, titolo, storia_ticket')
  if (!ctx.ok) return ctx.response
  const { supabase, ticket } = ctx

  const tag = String(ticket.n_tag ?? '').trim()
  if (!tag) return NextResponse.json({ ok: true, aggiunte: 0, message: 'Il ticket non ha un tag.' })

  const raccolta = await raccogliThreadDelTicket(supabase, tag)
  if (!raccolta.ok) {
    return NextResponse.json(
      { ok: false, message: 'Non riesco a leggere le email del ticket.' },
      { status: raccolta.timeout ? 504 : 500 }
    )
  }

  const storiaAttuale = Array.isArray(ticket.storia_ticket) ? (ticket.storia_ticket as string[]) : []
  const giaAnalizzate = codiciEmailInStoria(storiaAttuale)
  /** Thread di ogni email: serve anche a completare le note salvate senza thread. */
  const threadPerCodice = new Map<string, string>()

  // Prima analisi su questo dispositivo: solo le email recenti.
  const soglia =
    dopoRichiesto && !Number.isNaN(dopoRichiesto.getTime())
      ? dopoRichiesto
      : new Date(Date.now() - GIORNI_PRIMA_ANALISI * 24 * 60 * 60 * 1000)

  const candidate: EmailCandidata[] = []
  let ultimaData: string | null = null

  for (const { thread } of raccolta.threads) {
    for (const e of thread.emails) {
      threadPerCodice.set(codiceEmail(e.uniqueId), nomeThreadPulito(thread.nome))
      if (!e.date) continue
      const quando = new Date(e.date)
      if (Number.isNaN(quando.getTime())) continue
      if (!ultimaData || quando > new Date(ultimaData)) ultimaData = e.date
      if (quando <= soglia) continue

      const codice = codiceEmail(e.uniqueId)
      if (giaAnalizzate.has(codice)) continue

      candidate.push({
        codice,
        data: e.date,
        direzione: e.direction === 'outbound' ? 'inviata da noi' : e.direction === 'inbound' ? 'ricevuta' : 'non indicata',
        mittente: e.from_email || 'non indicato',
        oggetto: e.subject || thread.nome,
        thread: nomeThreadPulito(thread.nome),
        testo: testoSenzaCitazioni(getStoredEmailText(e)).slice(0, MAX_CARATTERI_EMAIL),
      })
    }
  }

  candidate.sort((a, b) => new Date(a.data).getTime() - new Date(b.data).getTime())
  const daAnalizzare = candidate.slice(-MAX_EMAIL_PER_ANALISI)

  const salva = async (nuove: NotaEmail[], analizzateFinoA: string | null) => {
    // Rilettura subito prima di scrivere, per non perdere note aggiunte nel frattempo.
    const { data: fresco, error: erroreFresco } = await supabase
      .from('ticket')
      .select('storia_ticket')
      .eq('id', ticket.id)
      .maybeSingle()

    if (erroreFresco || !fresco) {
      console.error('Note email, errore rilettura storia:', erroreFresco?.message)
      return NextResponse.json(
        { ok: false, message: 'Non riesco ad aggiornare la storia del ticket.' },
        { status: 500 }
      )
    }

    const storiaFresca = Array.isArray(fresco.storia_ticket) ? (fresco.storia_ticket as string[]) : []
    const presenti = codiciEmailInStoria(storiaFresca)
    const daAggiungere = nuove.filter((n) => n.codici.every((c) => !presenti.has(c)))
    const storia = compattaStoria(storiaFresca, daAggiungere, threadPerCodice)

    if (uguali(storia, storiaFresca)) {
      return NextResponse.json({ ok: true, aggiunte: 0, analizzateFinoA })
    }

    const { error: erroreUpdate } = await supabase
      .from('ticket')
      .update({ storia_ticket: storia })
      .eq('id', ticket.id)

    if (erroreUpdate) {
      console.error('Note email, errore salvataggio storia:', erroreUpdate.message)
      return NextResponse.json(
        { ok: false, message: 'Non ho i permessi per aggiornare la storia di questo ticket.' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      ok: true,
      aggiunte: daAggiungere.length,
      aggiornata: true,
      analizzateFinoA,
      storia,
    })
  }

  // Le note salvate con il formato precedente (senza thread, non unite)
  // si aggiornano anche quando non ci sono email nuove.
  const daRiordinare = !uguali(compattaStoria(storiaAttuale, [], threadPerCodice), storiaAttuale)

  if (daAnalizzare.length === 0) {
    if (daRiordinare) return salva([], ultimaData)
    return NextResponse.json({ ok: true, aggiunte: 0, analizzateFinoA: ultimaData })
  }

  const prompt = `Sei l'assistente di MyHRM, un gestionale di ticket.
Dalle email qui sotto, che riguardano il ticket ${tag} ("${ticket.titolo ?? ''}"), estrai SOLO le informazioni
da ricordare nella storia del ticket: decisioni, richieste ricevute o inviate, RISPOSTE, conferme, date di
rilascio o scadenze, blocchi, esiti di test, invio della mail che riporta il ticket.
Ignora saluti, ringraziamenti, inoltri senza contenuto e messaggi che non aggiungono nulla.

Regole:
- Usa SOLO il testo delle email. Non inventare nomi, date o decisioni.
- Al massimo UNA nota per email, in italiano, frase breve (max 200 caratteri), senza la data.
- Indica chi ha fatto cosa quando è chiaro (es. "Inviata a ... la richiesta di ...", "Il cliente conferma ...").
- Le RISPOSTE contano sempre: se un'email risponde a una domanda o a una proposta del thread, crea la nota
  con chi risponde e cosa dice (es. "Tommaso risponde che preferisce la prima opzione", "Luca accetta la call
  di venerdì"). Anche un "ok" o un "va bene" è una risposta se accetta o rifiuta una proposta.
- Considera solo il testo nuovo di ogni email: ignora la parte citata dei messaggi precedenti.
- Se un'email non contiene nulla di importante, non creare la nota.

Rispondi solo con JSON: {"note":[{"email":"<codice>","nota":"<testo>"}]}

EMAIL:
${daAnalizzare
  .map(
    (e) => `CODICE: ${e.codice}
DATA: ${e.data} · ${e.direzione} · da ${e.mittente}
THREAD: ${e.thread}
OGGETTO: ${e.oggetto}
TESTO:
${e.testo || '(testo non disponibile)'}`
  )
  .join('\n\n=====\n\n')}`

  let note: { email: string; nota: string }[] = []

  try {
    const risposta = await chiediAlModello(prompt, { json: true })
    const json = JSON.parse(risposta || '{}')
    note = Array.isArray(json?.note) ? json.note : []
  } catch (error) {
    console.error('Note email, errore AI o JSON:', error)
    return NextResponse.json(
      { ok: false, message: 'Il servizio AI non risponde: le note dalle email verranno aggiunte più tardi.' },
      { status: 503 }
    )
  }

  const perCodice = new Map(daAnalizzare.map((e) => [e.codice, e]))
  const nuove: NotaEmail[] = []
  const usati = new Set<string>()

  for (const n of note) {
    const email = perCodice.get(String(n?.email ?? ''))
    const testo = String(n?.nota ?? '')
      .replace(/\s+/g, ' ')
      .replace(/\[|\]/g, '')
      .replace(/ · /g, ', ')
      .trim()
      .slice(0, MAX_LUNGHEZZA_NOTA)
    if (!email || !testo || usati.has(email.codice)) continue
    usati.add(email.codice)
    nuove.push({
      data: giornoItaliano(email.data),
      thread: email.thread || null,
      codici: [email.codice],
      testi: [testo],
    })
  }

  const analizzateFinoA = daAnalizzare[daAnalizzare.length - 1]?.data ?? ultimaData

  if (nuove.length === 0 && !daRiordinare) {
    return NextResponse.json({ ok: true, aggiunte: 0, analizzateFinoA })
  }

  return salva(nuove, analizzateFinoA)
}
