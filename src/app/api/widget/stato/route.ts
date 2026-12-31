import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'

/**
 * Stato di Supabase visto dal sito: quanto ci mettono login (Auth) e
 * database a rispondere. Usato dal widget "Stato del sistema".
 * Una query minima, solo su richiesta: non pesa sul database.
 */

export const dynamic = 'force-dynamic'

const LIMITE_MS = 5000
const LENTO_MS = 1500

type Misura = { ok: boolean; ms: number | null; lento: boolean; errore: string | null }

async function misura(fn: () => Promise<{ errore: string | null }>): Promise<Misura> {
  const inizio = Date.now()
  try {
    const esito = await Promise.race([
      fn(),
      new Promise<{ errore: string }>((resolve) =>
        setTimeout(() => resolve({ errore: `Nessuna risposta entro ${LIMITE_MS / 1000} s` }), LIMITE_MS)
      ),
    ])
    const ms = Date.now() - inizio
    return { ok: !esito.errore, ms, lento: ms > LENTO_MS, errore: esito.errore }
  } catch (err) {
    return { ok: false, ms: Date.now() - inizio, lento: false, errore: err instanceof Error ? err.message : 'Errore' }
  }
}

export async function GET() {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => cookieStore.getAll(), setAll: () => {} } }
  )

  let userId: string | null = null
  const auth = await misura(async () => {
    const { data, error } = await supabase.auth.getUser()
    userId = data.user?.id ?? null
    return { errore: error ? error.message : null }
  })

  if (auth.ok && !userId) {
    return NextResponse.json({ ok: false, message: 'Utente non autenticato.' }, { status: 401 })
  }

  const database = auth.ok
    ? await misura(async () => {
        const { error } = await supabase.from('profili').select('id').eq('id', userId!).limit(1)
        return { errore: error ? error.message : null }
      })
    : { ok: false, ms: null, lento: false, errore: 'Non controllato: il login non risponde' }

  return NextResponse.json(
    { ok: true, auth, database, controllato_il: new Date().toISOString() },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
