'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ExternalLink, FileCheck2, FileWarning, Loader2, Plus, RefreshCw } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import Drawer from '@/components/ui/Drawer'
import {
  TAG_DOC,
  censisci,
  type DocDaCensire,
  type DocumentoCensito,
  type MailDoc,
} from '@/lib/doc-censimento'

/**
 * Icona accanto ai filtri di /progetti: verde se tutti i documenti annunciati
 * nelle mail #DOC sono in documenti_operativi, rossa se ne manca qualcuno.
 * Cliccandola si apre l'elenco dei documenti da integrare.
 */

export type ProposteDoc = {
  nome_evolutiva: string
  document_link: string
  note_generali: string
  cliente_id: string
}

const PAGINA = 500
const MAX_MAIL = 3000

export default function DocCensimento({
  supabase,
  documenti,
  clienti,
  onIntegra,
}: {
  supabase: SupabaseClient
  documenti: DocumentoCensito[]
  clienti: { id: string; nome: string }[]
  /** Apre il modulo "Nuovo documento" già compilato. */
  onIntegra: (proposta: ProposteDoc) => void
}) {
  const [mail, setMail] = useState<MailDoc[] | null>(null)
  const [clientePerTag, setClientePerTag] = useState<Map<string, string>>(new Map())
  const [errore, setErrore] = useState<string | null>(null)
  const [caricamento, setCaricamento] = useState(false)
  const [aperto, setAperto] = useState(false)

  const carica = useCallback(async () => {
    setCaricamento(true)
    setErrore(null)

    const righe: MailDoc[] = []
    for (let da = 0; da < MAX_MAIL; da += PAGINA) {
      const { data, error } = await supabase
        .from('mail_threads')
        .select('id, n_tag, topic, subject, contenuto, body_html, emails, from_email, received_at, sent_at, data_invio, created_at')
        .or(`subject.ilike.%${TAG_DOC}%,topic.ilike.%${TAG_DOC}%`)
        .order('created_at', { ascending: false })
        .range(da, da + PAGINA - 1)

      if (error) {
        console.error('Errore lettura mail #DOC:', error.message, error)
        setErrore(`Non riesco a leggere le email: ${error.message}`)
        setCaricamento(false)
        return
      }
      const pagina = (data ?? []) as MailDoc[]
      righe.push(...pagina)
      if (pagina.length < PAGINA) break
    }

    // Cliente proposto: quello del ticket a cui la mail è collegata.
    const tags = Array.from(new Set(righe.map((r) => r.n_tag).filter((t): t is string => Boolean(t))))
    const mappa = new Map<string, string>()
    if (tags.length > 0) {
      const { data, error } = await supabase.from('ticket').select('n_tag, cliente_id').in('n_tag', tags.slice(0, 500))
      if (error) {
        console.warn('Cliente dei ticket non leggibile:', error.message)
      } else {
        for (const t of (data ?? []) as { n_tag: string | null; cliente_id: string | null }[]) {
          if (t.n_tag && t.cliente_id) mappa.set(t.n_tag, String(t.cliente_id))
        }
      }
    }

    setClientePerTag(mappa)
    setMail(righe)
    setCaricamento(false)
  }, [supabase])

  useEffect(() => {
    void carica()
  }, [carica])

  const esito = useMemo(() => (mail ? censisci(mail, documenti) : null), [mail, documenti])

  const clienteProposto = useCallback(
    (d: DocDaCensire) => {
      if (d.n_tag && clientePerTag.has(d.n_tag)) return clientePerTag.get(d.n_tag) ?? ''
      // Altrimenti un cliente il cui nome compare nell'oggetto.
      const oggetto = d.oggetto.toLowerCase()
      const trovato = [...clienti]
        .sort((a, b) => b.nome.length - a.nome.length)
        .find((c) => c.nome.length >= 3 && oggetto.includes(c.nome.toLowerCase()))
      return trovato?.id ?? ''
    },
    [clientePerTag, clienti]
  )

  const nomeCliente = (id: string) => clienti.find((c) => c.id === id)?.nome ?? null

  const stato: 'carico' | 'errore' | 'ok' | 'mancanti' =
    errore ? 'errore' : !esito ? 'carico' : esito.daCensire.length > 0 ? 'mancanti' : 'ok'

  const titolo =
    stato === 'carico'
      ? 'Controllo delle email #DOC in corso…'
      : stato === 'errore'
        ? errore ?? 'Errore'
        : stato === 'ok'
          ? `Tutti i documenti delle email #DOC sono censiti (${esito?.annunciati ?? 0})`
          : `${esito?.daCensire.length} documenti delle email #DOC da censire`

  return (
    <>
      <button
        type="button"
        className="ui-doc-check"
        data-stato={stato}
        onClick={() => setAperto(true)}
        title={titolo}
        aria-label={titolo}
      >
        {stato === 'carico' ? (
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        ) : stato === 'ok' ? (
          <FileCheck2 size={16} aria-hidden="true" />
        ) : (
          <FileWarning size={16} aria-hidden="true" />
        )}
        <span className="ui-doc-check-label">#DOC</span>
        {stato === 'mancanti' && <span className="ui-doc-check-n">{esito?.daCensire.length}</span>}
      </button>

      <Drawer
        open={aperto}
        onClose={() => setAperto(false)}
        eyebrow="Email #DOC"
        title={stato === 'mancanti' ? 'Documenti da integrare' : 'Censimento documenti'}
        width={600}
      >
        <div className="flex flex-wrap items-center gap-2">
          <p className="m-0 flex-1 text-sm text-[var(--ui-fg-2)]">
            {stato === 'carico' && 'Lettura delle email in corso…'}
            {stato === 'errore' && errore}
            {esito &&
              `${esito.mail} email lette · ${esito.annunciati} documenti annunciati · ${esito.censiti} censiti`}
          </p>
          <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={() => void carica()} disabled={caricamento}>
            <RefreshCw size={14} className={caricamento ? 'animate-spin' : undefined} aria-hidden="true" />
            Ricontrolla
          </button>
        </div>

        {stato === 'ok' && (
          <p className="ui-empty !p-6">
            {esito?.annunciati ? 'Tutti i documenti delle email #DOC sono già censiti.' : 'Nessuna email con #DOC trovata.'}
          </p>
        )}

        {esito && esito.daCensire.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {esito.daCensire.map((d) => {
              const clienteId = clienteProposto(d)
              return (
                <li key={d.chiave} className="ui-tc-riga !items-start">
                  <div className="min-w-0 flex-1">
                    <p className="m-0 text-sm font-semibold text-[var(--ui-fg)]">{d.nome}</p>
                    <p className="ui-meta m-0 mt-0.5 text-[12px] text-[var(--ui-fg-2)]">
                      {[
                        d.data ? new Date(d.data).toLocaleDateString('it-IT') : null,
                        d.mittente,
                        d.n_tag,
                        nomeCliente(clienteId),
                        d.mailIds.length > 1 ? `${d.mailIds.length} email` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {d.link ? (
                      <a href={d.link} target="_blank" rel="noreferrer" className="ui-doc-link" title={d.link}>
                        <ExternalLink size={12} aria-hidden="true" />
                        {d.link}
                      </a>
                    ) : (
                      <p className="m-0 mt-1 text-[12px] text-[var(--ui-meta-honey)]">
                        Nessun link nella mail: confrontato per nome.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    className="ui-btn ui-btn-sm ui-btn-primary shrink-0"
                    onClick={() => {
                      setAperto(false)
                      onIntegra({
                        nome_evolutiva: d.nome,
                        document_link: d.link ?? '',
                        cliente_id: clienteId,
                        note_generali: `Da email #DOC: "${d.oggetto}"${d.mittente ? ` (${d.mittente}` : ''}${
                          d.data ? `${d.mittente ? ', ' : ' ('}${new Date(d.data).toLocaleDateString('it-IT')})` : d.mittente ? ')' : ''
                        }`,
                      })
                    }}
                    title="Integra: apre il nuovo documento già compilato"
                    aria-label={`Integra ${d.nome}`}
                  >
                    <Plus size={14} aria-hidden="true" />
                    Integra
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Drawer>
    </>
  )
}
