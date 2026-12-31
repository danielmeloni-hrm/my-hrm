'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Copy, Eye, EyeOff, Plus, RefreshCw, Settings2, Star, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import Drawer from '@/components/ui/Drawer'
import { confirmDialog } from '@/lib/dialogs'
import { toast } from '@/lib/toast'
import {
  ETICHETTA_SALUTE,
  FREQUENZE_JOB,
  SALUTE_PROBLEMA,
  SORGENTI_JOB,
  TONO_SALUTE,
  esempiCollegamento,
  formatDataOra,
  formatDurata,
  nuovaChiaveJob,
  slugJob,
  statoJob,
  type Job,
  type JobRun,
} from '@/lib/job-monitor'

/**
 * Widget "Job di manutenzione": esito dell'ultima esecuzione, allarme se un
 * job non gira entro l'orario atteso, storico e avviso a chi lo segue.
 * Rilegge ogni 5 minuti (niente realtime, per non pesare sul database).
 */

const supabase = createClient()
const OGNI_MS = 5 * 60_000
const CHIAVE_AVVISI = 'myhrm-job-avvisi-visti'

const tabellaMancante = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || /job_monitor|job_run/.test(e.message ?? '') && /exist|schema cache/i.test(e.message ?? ''))

type Modulo = {
  id: string | null
  nome: string
  slug: string
  descrizione: string
  sorgente: string
  frequenza_minuti: number | null
  tolleranza_minuti: number
  attivo: boolean
}

const MODULO_VUOTO: Modulo = {
  id: null,
  nome: '',
  slug: '',
  descrizione: '',
  sorgente: 'pc',
  frequenza_minuti: 1440,
  tolleranza_minuti: 30,
  attivo: true,
}

export default function JobMonitorWidget({ compatto = false }: { compatto?: boolean }) {
  const [jobs, setJobs] = useState<Job[]>([])
  const [runs, setRuns] = useState<JobRun[]>([])
  const [userId, setUserId] = useState<string | null>(null)
  const [stato, setStato] = useState<'carico' | 'ok' | 'manca' | 'errore'>('carico')
  const [errore, setErrore] = useState<string | null>(null)
  const [aperto, setAperto] = useState<string | null>(null)
  const [gestione, setGestione] = useState(false)
  const [adesso, setAdesso] = useState(() => new Date())

  const carica = useCallback(async () => {
    const [{ data: utente }, jobsRes, runsRes] = await Promise.all([
      supabase.auth.getUser(),
      supabase
        .from('job_monitor')
        .select('id, slug, nome, descrizione, sorgente, frequenza_minuti, tolleranza_minuti, attivo, seguito_da, token, created_at')
        .order('nome', { ascending: true }),
      supabase
        .from('job_run')
        .select('id, job_id, stato, esecuzione, iniziato_il, finito_il, durata_ms, messaggio, ricevuto_il')
        .gte('ricevuto_il', new Date(Date.now() - 30 * 86_400_000).toISOString())
        .order('ricevuto_il', { ascending: false })
        .limit(600),
    ])
    setUserId(utente.user?.id ?? null)
    setAdesso(new Date())

    const err = jobsRes.error ?? runsRes.error
    if (err) {
      if (tabellaMancante(err)) {
        setStato('manca')
        return
      }
      console.error('Job monitor, errore lettura:', err.message)
      setErrore(err.message)
      setStato('errore')
      return
    }
    setJobs((jobsRes.data ?? []) as Job[])
    setRuns((runsRes.data ?? []) as JobRun[])
    setErrore(null)
    setStato('ok')
  }, [])

  useEffect(() => {
    void carica()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void carica()
    }, OGNI_MS)
    return () => clearInterval(timer)
  }, [carica])

  const runsPerJob = useMemo(() => {
    const m = new Map<string, JobRun[]>()
    for (const r of runs) m.set(r.job_id, [...(m.get(r.job_id) ?? []), r])
    return m
  }, [runs])

  const righe = useMemo(
    () =>
      jobs
        .map((job) => ({ job, runs: runsPerJob.get(job.id) ?? [], stato: statoJob(job, runsPerJob.get(job.id) ?? [], adesso) }))
        .sort((a, b) => Number(SALUTE_PROBLEMA.has(b.stato.salute)) - Number(SALUTE_PROBLEMA.has(a.stato.salute))),
    [jobs, runsPerJob, adesso]
  )

  const problemi = righe.filter((r) => SALUTE_PROBLEMA.has(r.stato.salute))

  // Avviso a chi segue: un toast per ogni nuovo problema di un job seguito.
  const avvisati = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (stato !== 'ok' || !userId) return
    if (!avvisati.current) {
      try {
        avvisati.current = new Set(JSON.parse(window.localStorage.getItem(CHIAVE_AVVISI) ?? '[]'))
      } catch {
        avvisati.current = new Set()
      }
    }
    const visti = avvisati.current
    let nuovi = false
    for (const r of problemi) {
      if (!r.job.seguito_da.includes(userId)) continue
      const chiave = `${r.job.id}:${r.stato.salute}:${r.stato.ultimo?.id ?? 'nessuno'}`
      if (visti.has(chiave)) continue
      visti.add(chiave)
      nuovi = true
      toast(`${r.job.nome}: ${ETICHETTA_SALUTE[r.stato.salute].toLowerCase()}. ${r.stato.dettaglio}`, 'error')
    }
    if (nuovi) {
      try {
        window.localStorage.setItem(CHIAVE_AVVISI, JSON.stringify(Array.from(visti).slice(-200)))
      } catch {
        /* archivio del browser non disponibile */
      }
    }
  }, [problemi, stato, userId])

  const segui = async (job: Job) => {
    if (!userId) return
    const segue = job.seguito_da.includes(userId)
    const { error } = await supabase.rpc('job_monitor_segui', { p_job: job.id, p_segui: !segue })
    if (error) {
      toast(`Non riesco a ${segue ? 'smettere di seguire' : 'seguire'} il job: ${error.message}`, 'error')
      return
    }
    toast(segue ? `Non segui più ${job.nome}.` : `Segui ${job.nome}: riceverai un avviso se fallisce o non gira.`)
    void carica()
  }

  if (stato === 'carico') return <p className="ui-meta m-0 p-4 text-[var(--ui-fg-2)]">Caricamento dei job…</p>

  if (stato === 'manca') {
    return (
      <p className="ui-meta m-0 p-4 text-sm">
        Il monitoraggio dei job non è ancora attivo: esegui <code>supabase/monitor_job.sql</code> nel SQL Editor di
        Supabase.
      </p>
    )
  }

  return (
    <div className="ui-jm">
      <div className="ui-jm-top">
        <span className="ui-jm-sum" data-tone={problemi.length ? 'danger' : jobs.length ? 'ok' : 'idle'}>
          <span className="ui-dot" data-tone={problemi.length ? 'danger' : jobs.length ? 'ok' : 'idle'} aria-hidden="true" />
          {jobs.length === 0
            ? 'Nessun job registrato'
            : problemi.length
              ? `${problemi.length} ${problemi.length === 1 ? 'job da controllare' : 'job da controllare'} su ${jobs.length}`
              : `Tutti i ${jobs.length} job sono a posto`}
        </span>
        <span className="ui-meta ml-auto text-[11px] text-[var(--ui-fg-2)]">agg. {formatDataOra(adesso)}</span>
        <button type="button" className="ui-kc-icon" onClick={() => void carica()} title="Ricontrolla ora" aria-label="Ricontrolla ora">
          <RefreshCw size={14} aria-hidden="true" />
        </button>
        {compatto ? (
          <Link href="/settings/widget" className="ui-kc-icon" title="Apri il monitoraggio completo" aria-label="Apri il monitoraggio completo">
            <Settings2 size={14} aria-hidden="true" />
          </Link>
        ) : (
          <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={() => setGestione(true)}>
            <Settings2 size={14} aria-hidden="true" />
            Gestisci job
          </button>
        )}
      </div>

      {errore && (
        <p className="ui-banner m-0" role="alert">
          {errore}
        </p>
      )}

      {jobs.length === 0 ? (
        <div className="ui-empty !p-5">
          Registra il primo job per vederne qui l&apos;esito.
          {compatto && (
            <>
              {' '}
              <Link href="/settings/widget" className="ui-link-arrow">
                Vai al monitoraggio
              </Link>
            </>
          )}
        </div>
      ) : (
        <ul className="ui-jm-list">
          {righe.map(({ job, runs: storico, stato: s }) => {
            const tono = TONO_SALUTE[s.salute]
            const segue = !!userId && job.seguito_da.includes(userId)
            const espanso = !compatto && aperto === job.id
            return (
              <li key={job.id} className="ui-jm-row" data-tone={tono}>
                <div className="ui-jm-main">
                  <span className="ui-dot" data-tone={tono} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="ui-jm-name">
                      {job.nome}
                      <span className="ui-chip ui-chip-sm" data-tone={tono === 'ok' ? undefined : tono === 'danger' ? 'danger' : tono === 'warn' ? 'honey' : 'link'}>
                        {ETICHETTA_SALUTE[s.salute]}
                      </span>
                    </p>
                    <p className="ui-jm-sub" title={s.dettaglio}>
                      {s.ultimo ? `Ultima: ${formatDataOra(s.ultimo.ricevuto_il)}` : 'Nessuna esecuzione'}
                      {s.ultimo?.durata_ms != null && ` · ${formatDurata(s.ultimo.durata_ms)}`}
                      {' · '}
                      {s.dettaglio}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="ui-kc-icon"
                    aria-pressed={segue}
                    onClick={() => void segui(job)}
                    title={segue ? 'Segui questo job: clicca per smettere' : 'Segui: ricevi un avviso se fallisce o non gira'}
                    aria-label={segue ? `Smetti di seguire ${job.nome}` : `Segui ${job.nome}`}
                  >
                    <Star size={15} fill={segue ? 'currentColor' : 'none'} aria-hidden="true" />
                  </button>
                  {!compatto && (
                    <button
                      type="button"
                      className="ui-kc-icon"
                      onClick={() => setAperto(espanso ? null : job.id)}
                      aria-expanded={espanso}
                      aria-label={espanso ? `Chiudi lo storico di ${job.nome}` : `Apri lo storico di ${job.nome}`}
                    >
                      {espanso ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
                    </button>
                  )}
                </div>

                {espanso && (
                  <div className="ui-jm-hist">
                    {job.descrizione && <p className="m-0 text-[13px] text-[var(--ui-fg-2)]">{job.descrizione}</p>}
                    <p className="ui-meta m-0 text-[12px] text-[var(--ui-fg-2)]">
                      {SORGENTI_JOB[job.sorgente as keyof typeof SORGENTI_JOB] ?? job.sorgente}
                      {' · '}
                      {FREQUENZE_JOB.find((f) => f.minuti === job.frequenza_minuti)?.etichetta ??
                        (job.frequenza_minuti ? `Ogni ${job.frequenza_minuti} minuti` : 'Nessun controllo')}
                      {job.frequenza_minuti ? ` (+${job.tolleranza_minuti} min di tolleranza)` : ''}
                      {s.attesoEntro && ` · prossima entro ${formatDataOra(s.attesoEntro)}`}
                    </p>
                    {storico.length === 0 ? (
                      <p className="ui-meta m-0 text-[12px]">Nessuna esecuzione negli ultimi 30 giorni.</p>
                    ) : (
                      <ol className="ui-jm-runs">
                        {storico.slice(0, 15).map((r) => (
                          <li key={r.id}>
                            <span className="ui-dot" data-tone={TONO_SALUTE[r.stato]} aria-hidden="true" />
                            <span className="ui-meta shrink-0">{formatDataOra(r.ricevuto_il)}</span>
                            <span className="shrink-0">{ETICHETTA_SALUTE[r.stato]}</span>
                            {r.durata_ms != null && <span className="ui-meta shrink-0">{formatDurata(r.durata_ms)}</span>}
                            <span className="min-w-0 truncate text-[var(--ui-fg-2)]" title={r.messaggio ?? undefined}>
                              {r.messaggio}
                            </span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {!compatto && (
        <GestioneJob aperto={gestione} onClose={() => setGestione(false)} jobs={jobs} onCambio={() => void carica()} />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Gestione: crea, modifica, elimina, chiave ed esempi di collegamento  */
/* ------------------------------------------------------------------ */

function GestioneJob({
  aperto,
  onClose,
  jobs,
  onCambio,
}: {
  aperto: boolean
  onClose: () => void
  jobs: Job[]
  onCambio: () => void
}) {
  const [modulo, setModulo] = useState<Modulo | null>(null)
  const [slugToccato, setSlugToccato] = useState(false)
  const [salvo, setSalvo] = useState(false)
  const [selezionato, setSelezionato] = useState<string | null>(null)

  const jobSelezionato = jobs.find((j) => j.id === selezionato) ?? null

  const nuovo = () => {
    setModulo({ ...MODULO_VUOTO })
    setSlugToccato(false)
    setSelezionato(null)
  }

  const modifica = (j: Job) => {
    setModulo({
      id: j.id,
      nome: j.nome,
      slug: j.slug,
      descrizione: j.descrizione ?? '',
      sorgente: j.sorgente,
      frequenza_minuti: j.frequenza_minuti,
      tolleranza_minuti: j.tolleranza_minuti,
      attivo: j.attivo,
    })
    setSlugToccato(true)
    setSelezionato(j.id)
  }

  const salva = async () => {
    if (!modulo) return
    const nome = modulo.nome.trim()
    const slug = slugJob(modulo.slug || nome)
    if (!nome) return toast('Scrivi il nome del job.', 'error')
    if (slug.length < 2) return toast('Il codice del job deve avere almeno 2 caratteri.', 'error')

    setSalvo(true)
    const riga = {
      nome,
      slug,
      descrizione: modulo.descrizione.trim() || null,
      sorgente: modulo.sorgente,
      frequenza_minuti: modulo.frequenza_minuti,
      tolleranza_minuti: Math.max(0, Math.min(10080, Math.round(modulo.tolleranza_minuti || 0))),
      attivo: modulo.attivo,
    }
    const res = modulo.id
      ? await supabase.from('job_monitor').update(riga).eq('id', modulo.id).select('id').single()
      : await supabase.from('job_monitor').insert(riga).select('id').single()
    setSalvo(false)

    if (res.error) {
      console.error('Job monitor, errore salvataggio:', res.error.message)
      toast(
        res.error.code === '23505' ? `Esiste già un job con il codice "${slug}".` : `Salvataggio non riuscito: ${res.error.message}`,
        'error'
      )
      return
    }
    toast(modulo.id ? 'Job aggiornato.' : 'Job creato: ora collegalo con la sua chiave.')
    setSelezionato(String(res.data.id))
    setModulo(null)
    onCambio()
  }

  const elimina = async (j: Job) => {
    const ok = await confirmDialog({
      title: `Eliminare il job "${j.nome}"?`,
      message: 'Spariscono anche tutte le sue esecuzioni. Lo script che lo chiama riceverà "Chiave non riconosciuta".',
      confirmLabel: 'Elimina job',
      tone: 'danger',
    })
    if (!ok) return
    const { error } = await supabase.from('job_monitor').delete().eq('id', j.id)
    if (error) return toast(`Eliminazione non riuscita: ${error.message}`, 'error')
    toast('Job eliminato.')
    setSelezionato(null)
    setModulo(null)
    onCambio()
  }

  const rigenera = async (j: Job) => {
    const ok = await confirmDialog({
      title: 'Generare una chiave nuova?',
      message: 'La chiave attuale smette subito di funzionare: dovrai aggiornarla nello script o nel flusso che chiama il job.',
      confirmLabel: 'Genera chiave nuova',
      tone: 'danger',
    })
    if (!ok) return
    const { error } = await supabase.from('job_monitor').update({ token: nuovaChiaveJob() }).eq('id', j.id)
    if (error) return toast(`Non riesco a cambiare la chiave: ${error.message}`, 'error')
    toast('Chiave nuova generata.')
    onCambio()
  }

  return (
    <Drawer open={aperto} onClose={onClose} eyebrow="Monitoraggio" title="Gestisci job" width={640}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="m-0 flex-1 text-sm text-[var(--ui-fg-2)]">
          Ogni job chiama MyHRM con la sua chiave a fine esecuzione. Se non chiama entro la frequenza attesa risulta
          &quot;non eseguito&quot;.
        </p>
        <button type="button" className="ui-btn ui-btn-sm ui-btn-primary" onClick={nuovo}>
          <Plus size={14} aria-hidden="true" />
          Nuovo job
        </button>
      </div>

      {modulo && (
        <form
          className="ui-jm-form"
          onSubmit={(e) => {
            e.preventDefault()
            void salva()
          }}
        >
          <h3 className="ui-label m-0">{modulo.id ? 'Modifica job' : 'Nuovo job'}</h3>
          <label>
            Nome
            <input
              className="ui-input"
              value={modulo.nome}
              maxLength={80}
              required
              autoFocus
              onChange={(e) =>
                setModulo({ ...modulo, nome: e.target.value, slug: slugToccato ? modulo.slug : slugJob(e.target.value) })
              }
              placeholder="Backup notturno BigQuery"
            />
          </label>
          <label>
            Codice
            <input
              className="ui-input font-mono"
              value={modulo.slug}
              maxLength={60}
              onChange={(e) => {
                setSlugToccato(true)
                setModulo({ ...modulo, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })
              }}
            />
          </label>
          <label className="ui-jm-wide">
            Descrizione
            <textarea
              className="ui-input"
              rows={2}
              maxLength={1000}
              value={modulo.descrizione}
              onChange={(e) => setModulo({ ...modulo, descrizione: e.target.value })}
              placeholder="Cosa fa, dove gira, chi contattare se fallisce"
            />
          </label>
          <label>
            Dove gira
            <select className="ui-input" value={modulo.sorgente} onChange={(e) => setModulo({ ...modulo, sorgente: e.target.value })}>
              {Object.entries(SORGENTI_JOB).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Frequenza attesa
            <select
              className="ui-input"
              value={modulo.frequenza_minuti ?? ''}
              onChange={(e) => setModulo({ ...modulo, frequenza_minuti: e.target.value ? Number(e.target.value) : null })}
            >
              {FREQUENZE_JOB.map((f) => (
                <option key={f.etichetta} value={f.minuti ?? ''}>
                  {f.etichetta}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tolleranza (minuti)
            <input
              className="ui-input"
              type="number"
              min={0}
              max={10080}
              value={modulo.tolleranza_minuti}
              disabled={!modulo.frequenza_minuti}
              onChange={(e) => setModulo({ ...modulo, tolleranza_minuti: Number(e.target.value) })}
            />
          </label>
          <label className="ui-jm-check">
            <input type="checkbox" checked={modulo.attivo} onChange={(e) => setModulo({ ...modulo, attivo: e.target.checked })} />
            Attivo
          </label>
          <div className="ui-jm-wide flex justify-end gap-2">
            <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={() => setModulo(null)}>
              Annulla
            </button>
            <button type="submit" className="ui-btn ui-btn-sm ui-btn-primary" disabled={salvo}>
              {salvo ? 'Salvataggio…' : 'Salva job'}
            </button>
          </div>
        </form>
      )}

      {jobs.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {jobs.map((j) => (
            <li key={j.id} className="ui-tc-riga">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setSelezionato(selezionato === j.id ? null : j.id)}>
                <span className="block text-sm font-semibold">{j.nome}</span>
                <span className="ui-meta block text-[12px] text-[var(--ui-fg-2)]">
                  {j.slug} · {SORGENTI_JOB[j.sorgente as keyof typeof SORGENTI_JOB] ?? j.sorgente}
                  {!j.attivo && ' · disattivato'}
                </span>
              </button>
              <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={() => setSelezionato(selezionato === j.id ? null : j.id)}>
                Collega
              </button>
              <button type="button" className="ui-kc-icon" onClick={() => modifica(j)} aria-label={`Modifica ${j.nome}`} title="Modifica">
                <Settings2 size={15} aria-hidden="true" />
              </button>
              <button type="button" className="ui-kc-icon ui-kc-icon-danger" onClick={() => void elimina(j)} aria-label={`Elimina ${j.nome}`} title="Elimina">
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {jobSelezionato && !modulo && <Collegamento job={jobSelezionato} onRigenera={() => void rigenera(jobSelezionato)} />}
    </Drawer>
  )
}

function Collegamento({ job, onRigenera }: { job: Job; onRigenera: () => void }) {
  const [mostra, setMostra] = useState(false)
  const [scheda, setScheda] = useState<'powershell' | 'curl' | 'n8n' | 'powerAutomate' | 'github'>('powershell')
  const origine = typeof window !== 'undefined' ? window.location.origin : ''
  const esempi = esempiCollegamento(origine, mostra ? job.token : '<CHIAVE_DEL_JOB>')

  const copia = async (testo: string, cosa: string) => {
    try {
      await navigator.clipboard.writeText(testo)
      toast(`${cosa} copiato.`)
    } catch {
      toast('Copia non riuscita.', 'error')
    }
  }

  const SCHEDE = [
    ['powershell', 'PowerShell'],
    ['curl', 'curl / bash'],
    ['n8n', 'n8n'],
    ['powerAutomate', 'Power Automate'],
    ['github', 'GitHub Actions'],
  ] as const

  return (
    <section className="ui-jm-conn" aria-label={`Collegamento di ${job.nome}`}>
      <h3 className="ui-label m-0">Collega &quot;{job.nome}&quot;</h3>
      <div className="flex flex-wrap items-center gap-2">
        <code className="ui-jm-key">{mostra ? job.token : '•'.repeat(32)}</code>
        <button type="button" className="ui-kc-icon" onClick={() => setMostra((v) => !v)} aria-label={mostra ? 'Nascondi la chiave' : 'Mostra la chiave'}>
          {mostra ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
        </button>
        <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={() => void copia(job.token, 'Chiave')}>
          <Copy size={14} aria-hidden="true" />
          Copia chiave
        </button>
        <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={onRigenera}>
          <RefreshCw size={14} aria-hidden="true" />
          Chiave nuova
        </button>
      </div>
      <p className="m-0 text-[12px] text-[var(--ui-fg-2)]">
        La chiave va solo nello script o nel flusso del job (meglio come segreto/variabile), mai in chat o per email.
        Stati possibili: <code>ok</code>, <code>errore</code>, <code>avviso</code>, <code>in_corso</code>.
      </p>
      <div className="ui-seg" role="group" aria-label="Esempio per">
        {SCHEDE.map(([k, v]) => (
          <button key={k} type="button" aria-pressed={scheda === k} onClick={() => setScheda(k)}>
            {v}
          </button>
        ))}
      </div>
      <pre className="ui-jm-code">{esempi[scheda]}</pre>
      <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost self-start" onClick={() => void copia(esempi[scheda], 'Esempio')}>
        <Copy size={14} aria-hidden="true" />
        Copia esempio
      </button>
    </section>
  )
}
