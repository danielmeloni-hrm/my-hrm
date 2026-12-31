import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { sincronizzaKnowledge } from '@/lib/knowledge-sync'
import { registraJobInterno } from '@/lib/job-monitor-server'

/**
 * Aggiornamento della Knowledge dalle fonti: prepara proposte da approvare.
 * GET: job notturno di Vercel, con "Authorization: Bearer <CRON_SECRET>".
 * POST: pulsante "Aggiorna ora", solo per gli account @hrm.group con email
 * confermata (gli stessi che leggono la Knowledge).
 */

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const DOMINI_HRM = ['hrm.group']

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
  if (error || !user?.email) return null
  const dominio = user.email.split('@')[1]?.toLowerCase()
  if (!user.email_confirmed_at || !dominio || !DOMINI_HRM.includes(dominio)) return null
  return user
}

async function esegui() {
  const inizio = Date.now()
  try {
    const report = await sincronizzaKnowledge()
    // Se in /widget esiste il job "knowledge-sync", l'esito compare lì.
    await registraJobInterno('knowledge-sync', {
      stato: 'ok',
      durata_ms: Date.now() - inizio,
      messaggio: 'Sincronizzazione completata',
    })
    return NextResponse.json({ ok: true, report })
  } catch (err) {
    console.error('Errore sincronizzazione knowledge:', err)
    await registraJobInterno('knowledge-sync', {
      stato: 'errore',
      durata_ms: Date.now() - inizio,
      messaggio: err instanceof Error ? err.message.slice(0, 500) : 'Errore durante l\'aggiornamento',
    })
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : 'Errore durante l\'aggiornamento' },
      { status: 500 }
    )
  }
}

export async function GET(req: Request) {
  const segreto = process.env.CRON_SECRET
  if (!segreto || req.headers.get('authorization') !== `Bearer ${segreto}`) {
    return NextResponse.json({ ok: false, message: 'Non autorizzato' }, { status: 401 })
  }
  return esegui()
}

export async function POST() {
  const utente = await utenteHrm()
  if (!utente) {
    return NextResponse.json({ ok: false, message: 'Non autorizzato' }, { status: 401 })
  }
  return esegui()
}
