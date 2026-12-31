/**
 * Monitoraggio dei job di manutenzione: tipi e regole condivise da client e
 * server (vedi supabase/monitor_job.sql e /api/jobs/ping).
 *
 * Un job "parla" con MyHRM chiamando /api/jobs/ping con la sua chiave a ogni
 * esecuzione (inizio facoltativo, esito finale). MyHRM non va a interrogare
 * i sistemi esterni: se un job non chiama entro la frequenza attesa più la
 * tolleranza, risulta "non eseguito".
 */

export const STATI_RUN = ['ok', 'errore', 'avviso', 'in_corso'] as const
export type StatoRun = (typeof STATI_RUN)[number]

export const SORGENTI_JOB = {
  pc: 'Script su PC',
  n8n: 'n8n',
  power_automate: 'Power Automate',
  github: 'GitHub Actions',
  vercel: 'Cron di Vercel (MyHRM)',
  supabase: 'Supabase',
  altro: 'Altro',
} as const
export type SorgenteJob = keyof typeof SORGENTI_JOB

export const FREQUENZE_JOB: { minuti: number | null; etichetta: string }[] = [
  { minuti: null, etichetta: 'Nessun controllo' },
  { minuti: 15, etichetta: 'Ogni 15 minuti' },
  { minuti: 60, etichetta: 'Ogni ora' },
  { minuti: 240, etichetta: 'Ogni 4 ore' },
  { minuti: 1440, etichetta: 'Ogni giorno' },
  { minuti: 10080, etichetta: 'Ogni settimana' },
  { minuti: 43200, etichetta: 'Ogni mese (30 giorni)' },
]

export type Job = {
  id: string
  slug: string
  nome: string
  descrizione: string | null
  sorgente: string
  frequenza_minuti: number | null
  tolleranza_minuti: number
  attivo: boolean
  seguito_da: string[]
  token: string
  created_at: string
}

export type JobRun = {
  id: number
  job_id: string
  stato: StatoRun
  esecuzione: string | null
  iniziato_il: string | null
  finito_il: string | null
  durata_ms: number | null
  messaggio: string | null
  ricevuto_il: string
}

export type SaluteJob = 'ok' | 'errore' | 'avviso' | 'in_corso' | 'ritardo' | 'mai' | 'spento'

export const ETICHETTA_SALUTE: Record<SaluteJob, string> = {
  ok: 'Ok',
  errore: 'Errore',
  avviso: 'Avviso',
  in_corso: 'In corso',
  ritardo: 'Non eseguito',
  mai: 'Mai eseguito',
  spento: 'Disattivato',
}

/** Tono del design system per ogni stato (data-tone di ui-dot / ui-chip). */
export const TONO_SALUTE: Record<SaluteJob, 'ok' | 'danger' | 'warn' | 'work' | 'idle'> = {
  ok: 'ok',
  errore: 'danger',
  ritardo: 'danger',
  avviso: 'warn',
  in_corso: 'work',
  mai: 'idle',
  spento: 'idle',
}

/** Stati che contano come problema (icona rossa e avviso a chi segue). */
export const SALUTE_PROBLEMA = new Set<SaluteJob>(['errore', 'ritardo'])

export type StatoJob = {
  salute: SaluteJob
  ultimo: JobRun | null
  /** Quando ci si aspettava l'ultima esecuzione utile (solo con frequenza). */
  attesoEntro: Date | null
  /** Testo breve per la riga del widget. */
  dettaglio: string
}

const minuti = (n: number) => n * 60_000

/** Salute del job dalle sue esecuzioni (dalla più recente). */
export function statoJob(job: Job, runs: JobRun[], adesso = new Date()): StatoJob {
  const ultimo = runs[0] ?? null
  if (!job.attivo) return { salute: 'spento', ultimo, attesoEntro: null, dettaglio: 'Disattivato' }

  const finestra = job.frequenza_minuti ? minuti(job.frequenza_minuti + job.tolleranza_minuti) : null
  const riferimento = ultimo ? new Date(ultimo.ricevuto_il) : new Date(job.created_at)
  const attesoEntro = finestra ? new Date(riferimento.getTime() + finestra) : null
  const inRitardo = attesoEntro !== null && adesso > attesoEntro

  if (!ultimo) {
    return inRitardo
      ? { salute: 'ritardo', ultimo, attesoEntro, dettaglio: 'Nessuna esecuzione ricevuta' }
      : { salute: 'mai', ultimo, attesoEntro, dettaglio: 'In attesa della prima esecuzione' }
  }

  if (inRitardo) {
    return { salute: 'ritardo', ultimo, attesoEntro, dettaglio: `Atteso entro ${formatDataOra(attesoEntro)}` }
  }

  if (ultimo.stato === 'in_corso') {
    const daQuanto = adesso.getTime() - new Date(ultimo.iniziato_il ?? ultimo.ricevuto_il).getTime()
    const limite = minuti(Math.max(job.tolleranza_minuti, 60))
    return daQuanto > limite
      ? { salute: 'avviso', ultimo, attesoEntro, dettaglio: 'In corso da troppo tempo' }
      : { salute: 'in_corso', ultimo, attesoEntro, dettaglio: 'In esecuzione' }
  }

  return {
    salute: ultimo.stato,
    ultimo,
    attesoEntro,
    dettaglio: ultimo.messaggio?.trim() || ETICHETTA_SALUTE[ultimo.stato],
  }
}

export function formatDataOra(d: Date | string | null) {
  if (!d) return '—'
  const data = typeof d === 'string' ? new Date(d) : d
  return data.toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export function formatDurata(ms: number | null) {
  if (ms === null || ms === undefined) return null
  if (ms < 1000) return `${ms} ms`
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  return m < 60 ? `${m} min ${s % 60} s` : `${Math.floor(m / 60)} h ${m % 60} min`
}

export function slugJob(nome: string) {
  return nome
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

/** Chiave nuova per un job (64 caratteri esadecimali). */
export function nuovaChiaveJob() {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Esempi di collegamento per un job, con la chiave al posto giusto. */
export function esempiCollegamento(origine: string, chiave = '<CHIAVE_DEL_JOB>') {
  const url = `${origine}/api/jobs/ping`
  return {
    powershell: `$corpo = @{ stato = "ok"; messaggio = "Completato" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "${url}" -Headers @{ Authorization = "Bearer ${chiave}" } -ContentType "application/json" -Body $corpo`,
    curl: `curl -X POST "${url}" \\
  -H "Authorization: Bearer ${chiave}" \\
  -H "Content-Type: application/json" \\
  -d '{"stato":"ok","messaggio":"Completato"}'`,
    n8n: `Nodo "HTTP Request" alla fine del flusso (e uno sul ramo di errore con "stato":"errore"):
- Method: POST
- URL: ${url}
- Header: Authorization = Bearer ${chiave}
- Body (JSON): {"stato":"ok","messaggio":"{{ $json.riepilogo ?? 'Completato' }}"}`,
    powerAutomate: `Azione "HTTP" come ultimo passo (e una in "Configura esecuzione dopo: non riuscito" con "stato":"errore"):
- Metodo: POST
- URI: ${url}
- Intestazioni: Authorization = Bearer ${chiave}; Content-Type = application/json
- Corpo: {"stato":"ok","messaggio":"Completato"}`,
    github: `- name: Avvisa MyHRM
  if: always()
  run: |
    curl -s -X POST "${url}" \\
      -H "Authorization: Bearer \${{ secrets.MYHRM_JOB_KEY }}" \\
      -H "Content-Type: application/json" \\
      -d "{\\"stato\\":\\"\${{ job.status == 'success' && 'ok' || 'errore' }}\\",\\"messaggio\\":\\"\${{ github.workflow }} #\${{ github.run_number }}\\"}"`,
  }
}
