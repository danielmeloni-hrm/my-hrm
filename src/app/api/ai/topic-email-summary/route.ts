import { NextResponse, type NextRequest } from 'next/server'
import { getStoredEmailText, groupRowsIntoThreads, type MailThreadRow } from '@/lib/mail-thread-utils'
import {
  COLONNE_MAIL,
  chiediAlModello,
  contestoUtenteEmail,
  testoSenzaCitazioni,
} from '@/lib/ticket-mail-server'
import { normalizzaRiepilogo, type RispostaRiepilogo } from '@/lib/topic-riepilogo'

/**
 * Riepilogo AI delle email di un topic, dalla pagina /topic_email:
 * recap, cose da fare, cose chiuse, decisioni, chi aspetta cosa, rischi, date.
 *
 * Il client manda solo gli id delle righe di mail_threads che vede con i
 * filtri attivi. Le email si rileggono qui con la sessione dell'utente
 * (RLS), quindi non si fida del testo arrivato dal browser.
 */

export const runtime = 'nodejs'
export const maxDuration = 60

const MAX_ID = 3000
const MAX_THREAD = 60
const MAX_CARATTERI_EMAIL = 6000
const MAX_CARATTERI_TOTALI = 280000
const MIN_CARATTERI_EMAIL = 400
const BLOCCO_ID = 200

const risposta = (body: RispostaRiepilogo, status = 200) => NextResponse.json(body, { status })

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const ids: string[] = Array.isArray(body?.rowIds)
    ? Array.from(new Set(body.rowIds.filter((x: unknown) => typeof x === 'string' || typeof x === 'number').map(String)))
    : []
  const topic = typeof body?.topic === 'string' ? body.topic.trim().slice(0, 200) : ''
  const cliente = typeof body?.cliente === 'string' ? body.cliente.trim().slice(0, 120) : ''

  if (ids.length === 0) return risposta({ ok: false, message: 'Nessuna email da riepilogare con questi filtri.' }, 400)
  if (ids.length > MAX_ID) {
    return risposta({ ok: false, message: `Troppe email (${ids.length}): restringi la ricerca o scegli un cliente.` }, 400)
  }

  const ctx = await contestoUtenteEmail()
  if (!ctx.ok) return ctx.response
  const { supabase } = ctx

  const righe: MailThreadRow[] = []
  for (let i = 0; i < ids.length; i += BLOCCO_ID) {
    const { data, error } = await supabase.from('mail_threads').select(COLONNE_MAIL).in('id', ids.slice(i, i + BLOCCO_ID))
    if (error) {
      console.error('Riepilogo topic, errore lettura email:', { message: error.message, code: error.code })
      return risposta(
        {
          ok: false,
          message:
            error.code === '57014'
              ? 'La lettura delle email ha impiegato troppo tempo. Riprova tra poco.'
              : 'Non riesco a leggere le email.',
        },
        error.code === '57014' ? 504 : 500
      )
    }
    righe.push(...((data ?? []) as MailThreadRow[]))
  }

  // Thread dal più recente; oltre il limite si tengono i più recenti.
  const tutti = groupRowsIntoThreads(righe)
    .filter((t) => t.emails.length > 0 || t.notes.length > 0)
    .sort((a, b) => (b.ultimaMail ?? '').localeCompare(a.ultimaMail ?? ''))

  if (tutti.length === 0) {
    return risposta({ ok: true, riepilogo: null, thread: 0, emailUsate: 0, message: 'Nessuna email leggibile con questi filtri.' })
  }

  const threads = tutti.slice(0, MAX_THREAD).reverse() // al modello dal meno recente
  const threadEsclusi = Math.max(0, tutti.length - MAX_THREAD)

  const testi = new Map<string, string>()
  let totaleGrezzo = 0
  for (const t of threads) {
    for (const e of t.emails) {
      const s = testoSenzaCitazioni(getStoredEmailText(e)).slice(0, MAX_CARATTERI_EMAIL)
      testi.set(e.uniqueId, s)
      totaleGrezzo += s.length
    }
  }
  const accorciate = totaleGrezzo > MAX_CARATTERI_TOTALI
  const limitePerEmail = accorciate
    ? Math.max(MIN_CARATTERI_EMAIL, Math.floor(MAX_CARATTERI_TOTALI / Math.max(1, testi.size)))
    : MAX_CARATTERI_EMAIL

  let emailUsate = 0
  const blocchi = threads.map((t) => {
    const r: string[] = [`THREAD: ${t.nome}${t.nTags.length ? ` (ticket ${t.nTags.join(', ')})` : ''} · ${t.emails.length} email`]
    for (const e of t.emails) {
      r.push(
        [
          `- EMAIL del ${e.date ?? 'data non indicata'}`,
          e.direction === 'outbound' ? '(inviata da noi)' : e.direction === 'inbound' ? '(ricevuta)' : '',
          e.from_email ? `da ${e.from_email}` : '',
          e.subject ? `· oggetto: ${e.subject}` : '',
          `\n${(testi.get(e.uniqueId) ?? '').slice(0, limitePerEmail) || '(testo non disponibile)'}`,
        ]
          .filter(Boolean)
          .join(' ')
      )
      emailUsate += 1
    }
    for (const n of t.notes) r.push(`- NOTA MANUALE del ${n.created_at}: ${String(n.nota ?? '').slice(0, 1500)}`)
    return r.join('\n')
  })

  const ambito = [topic && `topic "${topic}"`, cliente && `cliente ${cliente}`].filter(Boolean).join(', ') || 'i thread selezionati'

  const prompt = `Sei l'assistente di MyHRM, un gestionale di ticket.
Fai il punto, in italiano, su tutte le email che riguardano ${ambito}.

Regole:
- Usa SOLO le email e le note qui sotto. Non inventare nomi, date, decisioni, numeri o scadenze.
- "Inviata da noi" = il nostro team (HRM). "Ricevuta" = cliente o terzi.
- Leggi tutti i thread: lo stato attuale di un tema è dato dalle email più recenti.
- Una cosa è "chiusa" solo se le email lo dicono (fatto, rilasciato, risolto, confermato). Altrimenti è da fare o in attesa.
- Persone: usa i nomi o gli indirizzi come compaiono nelle email; se non è chiaro, null.
- Date in formato gg/mm/aaaa quando note; altrimenti null.
- "thread": il nome del thread da cui viene la voce, se ce n'è più di uno; altrimenti null.
- Frasi brevi e concrete. Niente ripetizioni tra sezioni.

Rispondi SOLO con un JSON con questa forma (liste vuote se non c'è nulla):
{
  "recap": "3-5 frasi: di cosa si tratta e a che punto siamo",
  "da_fare": [{ "cosa": "...", "chi": "chi deve farlo o null", "entro": "scadenza o null", "thread": "... o null" }],
  "chiuse": [{ "cosa": "...", "quando": "data o null", "thread": "... o null" }],
  "decisioni": [{ "decisione": "...", "chi": "chi l'ha presa o null", "quando": "data o null", "thread": "... o null" }],
  "attese": [{ "chi_aspetta": "...", "da_chi": "...", "cosa": "...", "da_quando": "data o null", "thread": "... o null" }],
  "rischi": ["problemi, blocchi o domande rimaste senza risposta"],
  "date": [{ "data": "gg/mm/aaaa", "evento": "scadenze, rilasci o incontri citati" }]
}

THREAD (${threads.length}, ${emailUsate} email, dal meno recente):

${blocchi.join('\n\n=====\n\n')}`

  try {
    const grezzo = await chiediAlModello(prompt, { json: true })
    let parsed: unknown = null
    try {
      parsed = JSON.parse(grezzo.replace(/^```(?:json)?\s*|\s*```$/g, ''))
    } catch {
      console.error('Riepilogo topic, JSON non valido dal modello:', grezzo.slice(0, 300))
    }
    const riepilogo = normalizzaRiepilogo(parsed)

    return risposta({
      ok: true,
      riepilogo,
      thread: threads.length,
      emailUsate,
      threadEsclusi,
      accorciate,
      generatedAt: new Date().toISOString(),
      message: riepilogo ? null : 'Il servizio AI non ha restituito un riepilogo valido. Riprova.',
    })
  } catch (error) {
    console.error('Riepilogo topic, errore AI:', error)
    return risposta({ ok: false, message: 'Il servizio AI non risponde in questo momento. Riprova tra qualche secondo.' }, 503)
  }
}
