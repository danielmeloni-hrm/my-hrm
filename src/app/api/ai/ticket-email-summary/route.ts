import { NextResponse, type NextRequest } from 'next/server'
import { getStoredEmailText } from '@/lib/mail-thread-utils'
import {
  ETICHETTA_ORIGINE,
  chiediAlModello,
  contestoTicket,
  raccogliThreadDelTicket,
  testoSenzaCitazioni,
} from '@/lib/ticket-mail-server'

/**
 * Resoconto AI dei thread email di un ticket: collegati (anche a mano) e
 * quelli in cui il tag compare nell'oggetto o nel corpo, con le note dei
 * thread. Sessione, ruolo e permessi: vedi contestoTicket().
 */

export const runtime = 'nodejs'

/**
 * Il resoconto legge TUTTE le email dei thread: se il testo complessivo
 * supera il budget, ogni email viene accorciata in modo uniforme invece di
 * escluderne qualcuna. Il budget sta ampiamente nel contesto del modello.
 */
const MAX_CARATTERI_EMAIL = 8000
const MAX_CARATTERI_TOTALI = 300000
const MIN_CARATTERI_EMAIL = 400

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const ticketId =
    typeof body?.ticketId === 'string' || typeof body?.ticketId === 'number'
      ? String(body.ticketId)
      : ''

  const ctx = await contestoTicket(ticketId)
  if (!ctx.ok) return ctx.response
  const { supabase, ticket } = ctx

  const tag = String(ticket.n_tag ?? '').trim()

  if (!tag) {
    return NextResponse.json({
      ok: true,
      tag: null,
      summary: null,
      threads: [],
      message: 'Il ticket non ha un tag: non so quali email cercare.',
    })
  }

  const raccolta = await raccogliThreadDelTicket(supabase, tag)

  if (!raccolta.ok) {
    return NextResponse.json(
      {
        ok: false,
        message: raccolta.timeout
          ? 'La ricerca nelle email ha impiegato troppo tempo. Riprova tra poco.'
          : 'Non riesco a leggere i thread del ticket.',
      },
      { status: raccolta.timeout ? 504 : 500 }
    )
  }

  const { threads, parziale } = raccolta

  const elenco = threads.map(({ thread, origine }) => ({
    key: thread.key,
    nome: thread.nome,
    origine,
    email: thread.emails.length,
    note: thread.notes.length,
    ultimaMail: thread.ultimaMail,
  }))

  if (threads.length === 0) {
    return NextResponse.json({
      ok: true,
      tag,
      summary: null,
      threads: [],
      parziale,
      message: `Nessun thread collegato al ticket e nessuna email con ${tag} nell'oggetto o nel corpo.`,
    })
  }

  // Testo nuovo di ogni email (senza le citazioni), dal thread meno recente.
  const ordinati = [...threads].reverse()
  const testi = new Map<string, string>()
  let totaleGrezzo = 0
  for (const { thread } of ordinati) {
    for (const e of thread.emails) {
      const testo = testoSenzaCitazioni(getStoredEmailText(e)).slice(0, MAX_CARATTERI_EMAIL)
      testi.set(e.uniqueId, testo)
      totaleGrezzo += testo.length
    }
  }

  const numeroEmail = testi.size
  const limitePerEmail =
    totaleGrezzo > MAX_CARATTERI_TOTALI && numeroEmail > 0
      ? Math.max(MIN_CARATTERI_EMAIL, Math.floor(MAX_CARATTERI_TOTALI / numeroEmail))
      : MAX_CARATTERI_EMAIL
  const accorciate = totaleGrezzo > MAX_CARATTERI_TOTALI

  let emailUsate = 0
  const blocchi: string[] = []

  for (const { thread, origine } of ordinati) {
    const righe: string[] = [
      `THREAD: ${thread.nome} (${ETICHETTA_ORIGINE[origine]} · ${thread.emails.length} email)`,
    ]

    for (const e of thread.emails) {
      const testo = (testi.get(e.uniqueId) ?? '').slice(0, limitePerEmail)
      righe.push(
        [
          `- EMAIL del ${e.date ?? 'data non indicata'}`,
          e.direction === 'outbound' ? '(inviata da noi)' : e.direction === 'inbound' ? '(ricevuta)' : '',
          e.from_email ? `da ${e.from_email}` : '',
          e.subject ? `· oggetto: ${e.subject}` : '',
          `\n${testo || '(testo non disponibile)'}`,
        ]
          .filter(Boolean)
          .join(' ')
      )
      emailUsate += 1
    }

    for (const n of thread.notes) {
      righe.push(`- NOTA MANUALE del ${n.created_at}: ${String(n.nota ?? '').slice(0, 1500)}`)
    }

    blocchi.push(righe.join('\n'))
  }

  const prompt = `Sei l'assistente di MyHRM, un gestionale di ticket.
Scrivi in italiano un resoconto dei thread email del ticket ${tag} ("${ticket.titolo ?? ''}").

Regole:
- Usa SOLO le email e le note qui sotto. Non inventare nomi, date, decisioni o numeri.
- Le "NOTE MANUALI" sono appunti del team sul thread: trattale come tali.
- Se un'informazione non c'è, non scriverla. Se i dati non bastano per un punto, dillo.
- Leggi TUTTE le email e le note: il resoconto deve tenere conto di ogni thread, comprese le risposte.
- Scrivi in Markdown con queste sezioni (salta quelle senza contenuto):
  **Situazione**: 2-3 frasi.
  **Cronologia**: elenco puntato dei passaggi importanti, uno per riga, con la data gg/mm all'inizio
  (richieste, risposte, decisioni, invii), dal più vecchio al più recente.
  **Decisioni prese**: elenco puntato.
  **Punti aperti**: elenco puntato.
  **Chi aspetta chi**: elenco puntato.
- Se ci sono più thread, indica il thread tra quadre nelle voci della cronologia quando serve a distinguerli.
- Frasi brevi; niente saluti o ripetizioni. Massimo circa 400 parole.

THREAD (${threads.length}, ${emailUsate} email, dal meno recente):

${blocchi.join('\n\n=====\n\n')}`

  try {
    const summary = await chiediAlModello(prompt)

    return NextResponse.json({
      ok: true,
      tag,
      summary: summary || null,
      threads: elenco,
      emailUsate,
      accorciate,
      parziale,
      message: summary ? null : 'Il servizio AI non ha restituito un resoconto. Riprova.',
      generatedAt: new Date().toISOString(),
    })
  } catch (error) {
    console.error('Resoconto email, errore AI:', error)
    return NextResponse.json(
      {
        ok: false,
        tag,
        threads: elenco,
        message: 'Il servizio AI non risponde in questo momento. Riprova tra qualche secondo.',
      },
      { status: 503 }
    )
  }
}
