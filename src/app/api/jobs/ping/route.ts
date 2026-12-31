import { leggiEsecuzione, salvaEsecuzione } from '@/lib/job-monitor-server'
import { supabaseAdmin } from '@/lib/supabase-admin'

/**
 * POST /api/jobs/ping: un job di manutenzione comunica un'esecuzione.
 *
 * Header: Authorization: Bearer <chiave del job> (la trovi in /widget › Gestisci job)
 * Corpo JSON (tutto facoltativo):
 *   { "stato": "ok" | "errore" | "avviso" | "in_corso",
 *     "messaggio": "testo breve", "durata_ms": 1234,
 *     "esecuzione": "id per unire inizio e fine",
 *     "iniziato_il": "ISO", "finito_il": "ISO", "dettagli": {...} }
 *
 * Il middleware esclude /api: l'unico controllo è la chiave del job.
 */

export const dynamic = 'force-dynamic'

const MASSIMO_BYTE = 64_000

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(req: Request) {
  const auth = req.headers.get('authorization') ?? ''
  const chiave = auth.replace(/^Bearer\s+/i, '').trim()
  if (!/^[a-f0-9]{32,128}$/i.test(chiave)) return json({ ok: false, message: 'Chiave mancante o non valida' }, 401)

  const testo = await req.text()
  if (Buffer.byteLength(testo, 'utf8') > MASSIMO_BYTE) return json({ ok: false, message: 'Corpo troppo grande' }, 413)

  let body: unknown = {}
  if (testo.trim()) {
    try {
      body = JSON.parse(testo)
    } catch {
      return json({ ok: false, message: 'Il corpo deve essere JSON' }, 400)
    }
  }

  const run = leggiEsecuzione(body)
  if (!run) return json({ ok: false, message: 'Stato non valido: usa ok, errore, avviso o in_corso' }, 400)

  const { data: job, error } = await supabaseAdmin
    .from('job_monitor')
    .select('id, slug, attivo')
    .eq('token', chiave.toLowerCase())
    .maybeSingle()

  if (error) {
    console.error('Job ping, errore lettura job:', error.message)
    return json({ ok: false, message: 'Errore del server' }, 500)
  }
  if (!job) return json({ ok: false, message: 'Chiave non riconosciuta' }, 401)

  const esito = await salvaEsecuzione(job.id as string, run)
  if (!esito.ok) {
    console.error(`Job ping ${job.slug}, errore salvataggio:`, esito.message)
    return json({ ok: false, message: 'Errore di salvataggio' }, 500)
  }

  return json({ ok: true, job: job.slug, stato: run.stato, aggiornata: esito.aggiornata, attivo: job.attivo })
}
