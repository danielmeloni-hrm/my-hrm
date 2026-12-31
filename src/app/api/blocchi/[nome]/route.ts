import { timingSafeEqual, createHash } from 'node:crypto'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { statoUtenteHrm } from '@/lib/auth-hrm'
import { MAX_BLOCCHI, MAX_BYTE_BLOCCO, SANDBOX_BLOCCO, isNomeBlocco, leggiTag } from '@/lib/blocchi'

/**
 * Blocchi HTML generati da un'altra AI (docs/blocchi-ai.md).
 *
 * PUT    /api/blocchi/<nome>   l'AI carica o sostituisce il blocco.
 *          Authorization: Bearer <BLOCCHI_UPLOAD_KEY>
 *          X-Titolo: titolo (obbligatorio la prima volta), X-Descrizione e X-Tag ("a, b"): facoltative
 *          (entrambi codificati con encodeURIComponent se hanno accenti)
 *          Corpo: il file HTML, che inizia con <!DOCTYPE html>
 * DELETE /api/blocchi/<nome>   l'AI toglie il blocco (stessa chiave).
 * GET    /api/blocchi/<nome>   l'HTML, per account HRM, isolato con CSP sandbox.
 *          Con If-None-Match risponde 304 senza rileggere l'HTML.
 * GET    /api/blocchi/<nome>?info=1   { titolo, aggiornato_il, … }
 *
 * Il middleware esclude /api: i controlli di accesso sono tutti qui.
 */

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ nome: string }> }

const testo = (msg: string, status: number) =>
  new Response(msg, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })

function chiaveValida(req: Request) {
  const attesa = process.env.BLOCCHI_UPLOAD_KEY
  const ricevuta = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  if (!attesa || !ricevuta) return false
  const h = (s: string) => createHash('sha256').update(s).digest()
  return timingSafeEqual(h(attesa), h(ricevuta))
}

function intestazione(req: Request, nome: string, max: number) {
  const grezzo = req.headers.get(nome)
  if (!grezzo) return null
  let valore = grezzo
  try {
    valore = decodeURIComponent(grezzo)
  } catch {
    // non codificato: si usa com'è
  }
  return valore.replace(/\s+/g, ' ').trim().slice(0, max) || null
}

const etag = (aggiornato: string) => `"${new Date(aggiornato).getTime()}"`

export async function PUT(req: Request, { params }: Ctx) {
  const { nome } = await params
  if (!chiaveValida(req)) return testo('Non autorizzato', 401)
  if (!isNomeBlocco(nome)) return testo('Nome non valido: minuscole, numeri e trattini (2-60 caratteri)', 400)

  const dichiarati = Number(req.headers.get('content-length') ?? 0)
  if (dichiarati > MAX_BYTE_BLOCCO) return testo('Blocco troppo grande (massimo 2 MB)', 413)
  const html = await req.text()
  const byte = Buffer.byteLength(html, 'utf8')
  if (byte > MAX_BYTE_BLOCCO) return testo('Blocco troppo grande (massimo 2 MB)', 413)
  if (!html.trimStart().toLowerCase().startsWith('<!doctype html')) {
    return testo('File non valido: deve iniziare con <!DOCTYPE html>', 400)
  }

  const { data: esistente, error: errLettura } = await supabaseAdmin
    .from('widget_blocchi')
    .select('nome, titolo')
    .eq('nome', nome)
    .maybeSingle()
  if (errLettura) {
    console.error(`Blocco ${nome}, errore lettura:`, errLettura.message)
    return testo('Errore di lettura', 500)
  }

  const titolo = intestazione(req, 'x-titolo', 80) ?? esistente?.titolo ?? null
  if (!titolo) return testo('Manca l\'intestazione X-Titolo (obbligatoria al primo caricamento)', 400)

  if (!esistente) {
    const { count, error } = await supabaseAdmin.from('widget_blocchi').select('nome', { count: 'exact', head: true })
    if (error) return testo('Errore di lettura', 500)
    if ((count ?? 0) >= MAX_BLOCCHI) return testo(`Troppi blocchi (massimo ${MAX_BLOCCHI}): eliminane qualcuno`, 409)
  }

  const descrizione = intestazione(req, 'x-descrizione', 300)
  const tagGrezzi = intestazione(req, 'x-tag', 400)
  const tag = tagGrezzi !== null ? leggiTag(tagGrezzi) : null
  const aggiornato_il = new Date().toISOString()
  const riga: Record<string, unknown> = {
    nome,
    titolo,
    ...(descrizione !== null ? { descrizione } : {}),
    html,
    byte,
    aggiornato_il,
  }
  let { error } = await supabaseAdmin.from('widget_blocchi').upsert(tag !== null ? { ...riga, tag } : riga)
  // Colonna "tag" non ancora creata (widget_dashboard.sql): si salva senza tag.
  if (error && tag !== null && /tag/.test(error.message) && /column|schema cache/i.test(error.message)) {
    ;({ error } = await supabaseAdmin.from('widget_blocchi').upsert(riga))
  }
  if (error) {
    console.error(`Blocco ${nome}, errore salvataggio:`, error.message)
    return testo('Errore di salvataggio', 500)
  }

  return Response.json({ ok: true, nome, titolo, tag: tag ?? undefined, aggiornato_il, byte, nuovo: !esistente })
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { nome } = await params
  if (!chiaveValida(req)) return testo('Non autorizzato', 401)
  if (!isNomeBlocco(nome)) return testo('Nome non valido', 400)
  const { error } = await supabaseAdmin.from('widget_blocchi').delete().eq('nome', nome)
  if (error) {
    console.error(`Blocco ${nome}, errore eliminazione:`, error.message)
    return testo('Errore di eliminazione', 500)
  }
  return Response.json({ ok: true, nome })
}

export async function GET(req: Request, { params }: Ctx) {
  const { nome } = await params
  const accesso = await statoUtenteHrm()
  if (accesso === 401) return testo('Accesso richiesto', 401)
  if (accesso === 403) return testo('Non autorizzato', 403)
  if (!isNomeBlocco(nome)) return testo('Blocco sconosciuto', 404)

  // Prima solo la data: costa poco e basta per il 304 e per ?info=1.
  const { data: info, error } = await supabaseAdmin
    .from('widget_blocchi')
    .select('nome, titolo, descrizione, aggiornato_il, byte')
    .eq('nome', nome)
    .maybeSingle()
  if (error) {
    console.error(`Blocco ${nome}, errore lettura:`, error.message)
    return testo('Errore di lettura', 500)
  }

  if (new URL(req.url).searchParams.has('info')) {
    return Response.json(
      { ok: true, caricato: Boolean(info), blocco: info ?? null },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  }

  if (!info) return testo('Blocco non ancora caricato', 404)

  const tag = etag(info.aggiornato_il as string)
  const intestazioni = {
    'Cache-Control': 'private, no-cache',
    ETag: tag,
    // Isolato anche se aperto direttamente: niente accesso a sessione e cookie di MyHRM.
    'Content-Security-Policy': `sandbox ${SANDBOX_BLOCCO}; frame-ancestors 'self'`,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  }
  if (req.headers.get('if-none-match') === tag) return new Response(null, { status: 304, headers: intestazioni })

  const { data, error: errHtml } = await supabaseAdmin.from('widget_blocchi').select('html').eq('nome', nome).maybeSingle()
  if (errHtml || !data) {
    if (errHtml) console.error(`Blocco ${nome}, errore lettura HTML:`, errHtml.message)
    return testo('Errore di lettura', 500)
  }

  return new Response(data.html as string, {
    headers: { ...intestazioni, 'Content-Type': 'text/html; charset=utf-8' },
  })
}
