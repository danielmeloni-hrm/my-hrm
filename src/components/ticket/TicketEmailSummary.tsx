'use client'

import { useCallback, useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { RotateCcw, Sparkles } from 'lucide-react'

type ThreadTrovato = {
  key: string
  nome: string
  origine: 'manuale' | 'collegato' | 'citato'
  email: number
  note: number
  ultimaMail: string | null
}

type Risposta = {
  ok: boolean
  tag?: string | null
  summary?: string | null
  threads?: ThreadTrovato[]
  emailUsate?: number
  accorciate?: boolean
  parziale?: boolean
  message?: string | null
  generatedAt?: string
}

const ETICHETTA_ORIGINE: Record<ThreadTrovato['origine'], string> = {
  manuale: 'inserito a mano',
  collegato: 'collegato al ticket',
  citato: 'tag nell’oggetto o nel corpo',
}

function dataBreve(iso: string | null) {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit' })
}

/**
 * Box "Resoconto email" della pagina ticket: l'AI riassume i thread del
 * ticket (collegati, anche a mano, e quelli in cui il tag compare
 * nell'oggetto o nel corpo), comprese le note scritte sui thread.
 */
export default function TicketEmailSummary({
  ticketId,
  nTag,
}: {
  ticketId: string
  nTag?: string | null
}) {
  const [stato, setStato] = useState<'caricamento' | 'pronto' | 'errore'>('caricamento')
  const [dati, setDati] = useState<Risposta | null>(null)
  const [mostraEmail, setMostraEmail] = useState(false)

  const carica = useCallback(async () => {
    setStato('caricamento')
    try {
      const res = await fetch('/api/ai/ticket-email-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId }),
      })
      const json: Risposta | null = await res.json().catch(() => null)

      if (!res.ok || !json?.ok) {
        setDati(json ?? { ok: false, message: 'Non è stato possibile preparare il resoconto.' })
        setStato('errore')
        return
      }

      setDati(json)
      setStato('pronto')
    } catch {
      setDati({ ok: false, message: 'Connessione non riuscita. Controlla la rete e riprova.' })
      setStato('errore')
    }
  }, [ticketId])

  useEffect(() => {
    if (ticketId) carica()
  }, [ticketId, carica])

  const threads = dati?.threads ?? []

  return (
    <section className="ui-card" aria-labelledby="h-resoconto-email" aria-busy={stato === 'caricamento'}>
      <div className="ui-card-head !mb-3">
        <h2 id="h-resoconto-email" className="ui-card-title flex items-center gap-2">
          <Sparkles className="ui-icon text-[var(--ui-link)]" strokeWidth={1.5} aria-hidden />
          Resoconto email
        </h2>
        <button
          type="button"
          className="ui-icon-btn"
          onClick={carica}
          disabled={stato === 'caricamento'}
          aria-label="Rigenera il resoconto"
          title="Rigenera il resoconto"
        >
          <RotateCcw className="ui-icon" strokeWidth={1.5} aria-hidden />
        </button>
      </div>

      <p className="ui-meta m-0 mb-4">
        Thread collegati al ticket, anche a mano, ed email con{' '}
        {nTag ? <strong className="font-medium text-[var(--ui-fg)]">{nTag}</strong> : 'il tag del ticket'} nell’oggetto o nel corpo
      </p>

      <div className="border-t border-[var(--border-strong)] pt-4" aria-live="polite">
        {stato === 'caricamento' && (
          <div className="flex flex-col gap-3" role="status">
            <span className="ui-meta">Leggo le email e preparo il resoconto…</span>
            <div className="grid gap-2" aria-hidden="true">
              {[92, 78, 85, 60].map((w) => (
                <div key={w} className="h-3 rounded-full bg-[var(--ui-sunken)]" style={{ width: `${w}%` }} />
              ))}
            </div>
          </div>
        )}

        {stato === 'errore' && (
          <div className="flex flex-col items-start gap-3">
            <p className="ui-error" role="alert">
              {dati?.message || 'Non è stato possibile preparare il resoconto.'}
            </p>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={carica}>
              Riprova
            </button>
          </div>
        )}

        {stato === 'pronto' && !dati?.summary && (
          <p className="m-0 text-sm text-[var(--ui-fg-2)]">
            {dati?.message || 'Nessun thread trovato per questo ticket.'}
          </p>
        )}

        {stato === 'pronto' && dati?.summary && (
          <>
            <div className="ui-markdown">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{dati.summary}</ReactMarkdown>
            </div>
            <p className="ui-meta mt-3 mb-0">
              Generato dall’AI su tutte le email: {threads.length} thread e {dati.emailUsate ?? 0} email
              {dati.accorciate ? ' (le più lunghe accorciate)' : ''}. Verifica date e decisioni importanti.
            </p>
          </>
        )}
      </div>

      {stato !== 'caricamento' && dati?.parziale && (
        <p className="ui-meta mt-3 mb-0">
          La ricerca nel corpo delle email non è riuscita: il resoconto usa solo i thread che ho trovato.
        </p>
      )}

      {stato !== 'caricamento' && threads.length > 0 && (
        <div className="mt-4 border-t border-[var(--ui-divider)] pt-3">
          <button
            type="button"
            className="ui-link-arrow"
            aria-expanded={mostraEmail}
            aria-controls="resoconto-email-elenco"
            onClick={() => setMostraEmail((v) => !v)}
          >
            {mostraEmail ? 'Nascondi' : 'Mostra'}{' '}
            {threads.length === 1 ? 'il thread usato' : `i ${threads.length} thread usati`}
          </button>

          {mostraEmail && (
            <ul id="resoconto-email-elenco" className="m-0 mt-2 flex list-none flex-col p-0">
              {threads.map((t) => (
                <li key={t.key} className="border-t border-[var(--ui-divider)] py-2.5 first:border-t-0">
                  <span className="block text-sm font-medium leading-snug">{t.nome}</span>
                  <span className="ui-meta">
                    {[
                      ETICHETTA_ORIGINE[t.origine],
                      t.ultimaMail ? `ultima mail ${dataBreve(t.ultimaMail)}` : 'nessuna mail',
                      `${t.email} email`,
                      t.note > 0 ? `${t.note} ${t.note === 1 ? 'nota' : 'note'}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
