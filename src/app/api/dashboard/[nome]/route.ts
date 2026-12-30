import { timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { DASHBOARD_SANDBOX, isDashboardNome } from '@/lib/dashboard-html'

/**
 * Dashboard HTML di Simona (ESS, Sika).
 *
 * PUT  /api/dashboard/<nome>          dal PC di Simona, con
 *                                     "Authorization: Bearer <DASHBOARD_UPLOAD_KEY>"
 *                                     e il file HTML come corpo.
 * GET  /api/dashboard/<nome>          l'HTML, solo per account @hrm.group
 *                                     con email confermata; isolato con
 *                                     CSP sandbox.
 * GET  /api/dashboard/<nome>?info=1   { caricata, aggiornato_il } per la pagina.
 *
 * Il middleware esclude /api: i controlli di accesso sono tutti qui.
 * La tabella dashboard_html si legge solo con la service role (nessuna policy).
 */

export const dynamic = 'force-dynamic'

const MASSIMO_BYTE = 4_000_000 // Vercel accetta richieste fino a 4,5 MB
const DOMINI_HRM = ['hrm.group']

type Ctx = { params: Promise<{ nome: string }> }

const testo = (msg: string, status: number) =>
  new Response(msg, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })

function chiaveValida(req: Request) {
  const chiave = process.env.DASHBOARD_UPLOAD_KEY
  if (!chiave) return false
  const attesa = Buffer.from(`Bearer ${chiave}`)
  const ricevuta = Buffer.from(req.headers.get('authorization') ?? '')
  return attesa.length === ricevuta.length && timingSafeEqual(attesa, ricevuta)
}

async function utenteHrm() {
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
    error,
  } = await supabase.auth.getUser()
  if (error || !user) return { stato: 401 as const }
  const dominio = user.email?.split('@')[1]?.toLowerCase()
  if (!user.email_confirmed_at || !dominio || !DOMINI_HRM.includes(dominio)) return { stato: 403 as const }
  return { stato: 200 as const }
}

/** Caricamento dal PC di Simona. */
export async function PUT(req: Request, { params }: Ctx) {
  const { nome } = await params
  if (!chiaveValida(req)) return testo('Non autorizzato', 401)
  if (!isDashboardNome(nome)) return testo('Dashboard sconosciuta', 404)

  const dichiarati = Number(req.headers.get('content-length') ?? 0)
  if (dichiarati > MASSIMO_BYTE) return testo('File troppo grande', 413)

  const html = await req.text()
  if (Buffer.byteLength(html, 'utf8') > MASSIMO_BYTE) return testo('File troppo grande', 413)
  if (!html.trimStart().toLowerCase().startsWith('<!doctype html')) {
    return testo('File non valido: deve iniziare con <!DOCTYPE html>', 400)
  }

  const aggiornato_il = new Date().toISOString()
  const { error } = await supabaseAdmin.from('dashboard_html').upsert({ nome, html, aggiornato_il })
  if (error) {
    console.error(`Errore salvataggio dashboard ${nome}:`, error.message, error)
    return testo('Errore di salvataggio', 500)
  }

  return Response.json({ ok: true, nome, aggiornato_il, byte: Buffer.byteLength(html, 'utf8') })
}

/** Lettura: l'HTML isolato, oppure solo le informazioni con ?info=1. */
export async function GET(req: Request, { params }: Ctx) {
  const { nome } = await params
  const accesso = await utenteHrm()
  if (accesso.stato === 401) return testo('Accesso richiesto', 401)
  if (accesso.stato === 403) return testo('Non autorizzato', 403)
  if (!isDashboardNome(nome)) return testo('Dashboard sconosciuta', 404)

  const soloInfo = new URL(req.url).searchParams.has('info')

  if (soloInfo) {
    const { data, error } = await supabaseAdmin
      .from('dashboard_html')
      .select('aggiornato_il')
      .eq('nome', nome)
      .maybeSingle()
    if (error) {
      console.error(`Errore lettura dashboard ${nome}:`, error.message, error)
      return Response.json({ ok: false, message: 'Errore di lettura' }, { status: 500 })
    }
    return Response.json(
      { ok: true, caricata: Boolean(data), aggiornato_il: data?.aggiornato_il ?? null },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  }

  const { data, error } = await supabaseAdmin
    .from('dashboard_html')
    .select('html')
    .eq('nome', nome)
    .maybeSingle()
  if (error) {
    console.error(`Errore lettura dashboard ${nome}:`, error.message, error)
    return testo('Errore di lettura', 500)
  }
  if (!data?.html) return testo('Dashboard non ancora caricata', 404)

  return new Response(data.html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      // Isolata anche se aperta direttamente: niente accesso a sessione e cookie di MyHRM.
      'Content-Security-Policy': `sandbox ${DASHBOARD_SANDBOX}; frame-ancestors 'self'`,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  })
}
