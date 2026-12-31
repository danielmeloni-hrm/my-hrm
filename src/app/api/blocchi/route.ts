import { supabaseAdmin } from '@/lib/supabase-admin'
import { statoUtenteHrm } from '@/lib/auth-hrm'
import type { InfoBlocco } from '@/lib/blocchi'

/** GET /api/blocchi: elenco dei blocchi caricati (senza l'HTML), per account HRM. */

export const dynamic = 'force-dynamic'

export async function GET() {
  const stato = await statoUtenteHrm()
  if (stato !== 200) {
    return Response.json({ ok: false, message: stato === 401 ? 'Accesso richiesto' : 'Non autorizzato' }, { status: stato })
  }

  const { data, error } = await supabaseAdmin
    .from('widget_blocchi')
    .select('nome, titolo, descrizione, aggiornato_il, byte')
    .order('titolo', { ascending: true })

  if (error) {
    const manca = error.code === '42P01' || error.code === 'PGRST205'
    if (!manca) console.error('Blocchi, errore elenco:', error.message)
    return Response.json(
      { ok: !manca ? false : true, blocchi: [], tabellaMancante: manca, message: manca ? null : 'Errore di lettura' },
      { status: manca ? 200 : 500 }
    )
  }

  return Response.json(
    { ok: true, blocchi: (data ?? []) as InfoBlocco[] },
    { headers: { 'Cache-Control': 'private, no-store' } }
  )
}
