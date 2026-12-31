import { supabaseAdmin } from '@/lib/supabase-admin'
import { STATI_RUN, type StatoRun } from '@/lib/job-monitor'

/**
 * Solo lato server: registra un'esecuzione di un job con la service role.
 * Usato da /api/jobs/ping (dopo il controllo della chiave) e dai job
 * interni di MyHRM (per esempio la sincronizzazione della Knowledge).
 */

export type NuovaEsecuzione = {
  stato: StatoRun
  esecuzione?: string | null
  iniziato_il?: string | null
  finito_il?: string | null
  durata_ms?: number | null
  messaggio?: string | null
  dettagli?: unknown
}

const GIORNI_STORICO = 90

const data = (v: unknown) => {
  if (typeof v !== 'string' || !v) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** Valida il corpo arrivato da uno script. Null se non è valido. */
export function leggiEsecuzione(body: unknown): NuovaEsecuzione | null {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const stato = String(b.stato ?? 'ok').toLowerCase().replace('-', '_') as StatoRun
  if (!STATI_RUN.includes(stato)) return null

  const durata = typeof b.durata_ms === 'number' && Number.isFinite(b.durata_ms) ? Math.max(0, Math.round(b.durata_ms)) : null
  let dettagli: unknown = b.dettagli ?? null
  if (dettagli !== null && JSON.stringify(dettagli).length > 20000) dettagli = { troncato: true }

  return {
    stato,
    esecuzione: typeof b.esecuzione === 'string' ? b.esecuzione.slice(0, 100) : null,
    iniziato_il: data(b.iniziato_il),
    finito_il: data(b.finito_il),
    durata_ms: durata,
    messaggio: typeof b.messaggio === 'string' ? b.messaggio.slice(0, 2000) : null,
    dettagli,
  }
}

/**
 * Salva l'esecuzione. Con lo stesso `esecuzione` di una riga già presente
 * (per esempio l'"in_corso" iniziale) aggiorna quella riga invece di
 * crearne una nuova. Ogni tanto pulisce lo storico più vecchio di 90 giorni.
 */
export async function salvaEsecuzione(jobId: string, run: NuovaEsecuzione) {
  const adesso = new Date().toISOString()
  const riga = {
    stato: run.stato,
    esecuzione: run.esecuzione ?? null,
    iniziato_il: run.iniziato_il ?? (run.stato === 'in_corso' ? adesso : null),
    finito_il: run.finito_il ?? (run.stato === 'in_corso' ? null : adesso),
    durata_ms: run.durata_ms ?? null,
    messaggio: run.messaggio ?? null,
    dettagli: run.dettagli ?? null,
    ricevuto_il: adesso,
  }

  if (run.esecuzione) {
    const { data: esistente, error } = await supabaseAdmin
      .from('job_run')
      .select('id, iniziato_il')
      .eq('job_id', jobId)
      .eq('esecuzione', run.esecuzione)
      .order('ricevuto_il', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) return { ok: false as const, message: error.message }

    if (esistente) {
      const iniziato = riga.iniziato_il ?? esistente.iniziato_il
      const durata =
        riga.durata_ms ??
        (iniziato && riga.finito_il ? Math.max(0, new Date(riga.finito_il).getTime() - new Date(iniziato).getTime()) : null)
      const { error: errUpd } = await supabaseAdmin
        .from('job_run')
        .update({ ...riga, iniziato_il: iniziato, durata_ms: durata })
        .eq('id', esistente.id)
      return errUpd ? { ok: false as const, message: errUpd.message } : { ok: true as const, aggiornata: true }
    }
  }

  const { error } = await supabaseAdmin.from('job_run').insert({ job_id: jobId, ...riga })
  if (error) return { ok: false as const, message: error.message }

  // Pulizia leggera dello storico: circa una volta ogni 20 esecuzioni.
  if (Math.random() < 0.05) {
    const limite = new Date(Date.now() - GIORNI_STORICO * 86_400_000).toISOString()
    const { error: errPul } = await supabaseAdmin.from('job_run').delete().eq('job_id', jobId).lt('ricevuto_il', limite)
    if (errPul) console.warn('Job monitor, pulizia storico non riuscita:', errPul.message)
  }

  return { ok: true as const, aggiornata: false }
}

/**
 * Per i job interni di MyHRM: registra l'esecuzione sul job con questo slug,
 * se qualcuno lo ha creato in /widget. Non lancia mai errori.
 */
export async function registraJobInterno(slug: string, run: NuovaEsecuzione) {
  try {
    const { data: job, error } = await supabaseAdmin.from('job_monitor').select('id').eq('slug', slug).maybeSingle()
    if (error || !job) return
    const esito = await salvaEsecuzione(job.id as string, run)
    if (!esito.ok) console.warn(`Job monitor, ${slug}: ${esito.message}`)
  } catch (err) {
    console.warn(`Job monitor, ${slug}:`, err)
  }
}
