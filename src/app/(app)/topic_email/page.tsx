'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  Mail,
  User,
  Briefcase,
  ChevronDown,
  ChevronUp,
  StickyNote,
  Tag,
  Inbox,
  Trash2,
  MessageSquare,
  ArrowDownLeft,
  ArrowUpRight,
  X,
} from 'lucide-react'
import { createClient } from '@/lib/supabase'
import AppPage from '@/components/ui/AppPage'
import TopicRiepilogo from '@/components/topic/TopicRiepilogo'
import {
  formatDate,
  formatDateTime,
  getStoredEmailText,
  groupRowsIntoThreads,
  type MailThreadRow,
  type ThreadGroup,
} from '@/lib/mail-thread-utils'
import { confirmDialog } from '@/lib/dialogs'

const supabase = createClient()

interface TicketInfo {
  id: string
  n_tag: string
  cliente: string | null
  assegnato: string | null
  assegnato_id: string | null
}

/** Thread arricchito con i ticket a cui risulta collegato. */
interface ThreadGroupConTicket extends ThreadGroup {
  tickets: TicketInfo[]
}

export default function MailThreadsPage() {
  const [rows, setRows] = useState<MailThreadRow[]>([])
  const [ticketMap, setTicketMap] = useState<Map<string, TicketInfo>>(new Map())
  const [openGroupKeys, setOpenGroupKeys] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [errore, setErrore] = useState<string | null>(null)
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [clienteFilter, setClienteFilter] = useState('tutti')
  const [assegnatoFilter, setAssegnatoFilter] = useState('tutti')
  const [olderThanDateFilter, setOlderThanDateFilter] = useState('')

  useEffect(() => {
    const loadUser = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (user?.id) {
        setCurrentUserId(user.id)
        setAssegnatoFilter(user.id)
      }
    }

    loadUser()
  }, [])

  const fetchThreads = async () => {
    setLoading(true)
    setErrore(null)

    const { data: mailData, error: mailError } = await supabase
      .from('mail_threads')
      .select('*')
      .order('created_at', { ascending: false })

    if (mailError) {
      // L'errore di Supabase è un Error: in console i suoi campi non si vedono
      // se lo si passa così com'è, quindi li scriviamo uno per uno.
      console.error('Errore mail_threads:', {
        message: mailError.message,
        code: mailError.code,
        details: mailError.details,
        hint: mailError.hint,
      })
      setErrore(mailError.message)
      setRows([])
      setLoading(false)
      return
    }

    const righe = (mailData || []) as MailThreadRow[]

    const nTags = Array.from(
      new Set(
        righe
          .map((row) => (row.n_tag || '').trim())
          .filter((tag) => tag.length > 0)
      )
    )

    if (nTags.length === 0) {
      setRows(righe)
      setTicketMap(new Map())
      setLoading(false)
      return
    }

    const { data: ticketData, error: ticketError } = await supabase
      .from('ticket')
      .select('id, n_tag, cliente_id, assignee')
      .in('n_tag', nTags)

    if (ticketError) {
      console.error('Errore ticket:', {
        message: ticketError.message,
        code: ticketError.code,
        details: ticketError.details,
        hint: ticketError.hint,
      })
      setErrore(ticketError.message)
      // Le mail restano consultabili anche senza i dati del ticket.
      setRows(righe)
      setTicketMap(new Map())
      setLoading(false)
      return
    }

    const clienteIds = Array.from(
      new Set((ticketData || []).map((t) => t.cliente_id).filter(Boolean))
    )

    const profiloIds = Array.from(
      new Set((ticketData || []).map((t) => t.assignee).filter(Boolean))
    )

    const [clientiRes, profiliRes] = await Promise.all([
      clienteIds.length > 0
        ? supabase.from('clienti').select('id, nome').in('id', clienteIds)
        : Promise.resolve({ data: [], error: null }),
      profiloIds.length > 0
        ? supabase
            .from('profili')
            .select('id, nome, nome_completo')
            .in('id', profiloIds)
        : Promise.resolve({ data: [], error: null }),
    ])

    // Gli errori qui non bloccano la pagina, ma vanno segnalati: prima
    // venivano ignorati e i nomi risultavano vuoti senza spiegazione.
    if (clientiRes.error) console.error('Errore clienti:', clientiRes.error)
    if (profiliRes.error) console.error('Errore profili:', profiliRes.error)

    const clientiMap = new Map(
      (clientiRes.data || []).map((cliente) => [cliente.id, cliente.nome])
    )

    const profiliMap = new Map(
      (profiliRes.data || []).map((profilo) => [
        profilo.id,
        profilo.nome_completo || profilo.nome || null,
      ])
    )

    setTicketMap(
      new Map(
        (ticketData || []).map((ticket) => [
          ticket.n_tag,
          {
            id: ticket.id,
            n_tag: ticket.n_tag,
            cliente: clientiMap.get(ticket.cliente_id) || null,
            assegnato: profiliMap.get(ticket.assignee) || null,
            assegnato_id: ticket.assignee || null,
          },
        ])
      )
    )

    setRows(righe)
    setLoading(false)
  }

  useEffect(() => {
    fetchThreads()
  }, [])

  /**
   * I thread sono globali: il raggruppamento non passa da n_tag, così lo
   * stesso thread collegato a più ticket resta una voce sola con l'elenco
   * dei ticket. I prefissi R:/I:/RE:/FW: sono già tolti dalla chiave.
   */
  const threadGroups = useMemo<ThreadGroupConTicket[]>(() => {
    return groupRowsIntoThreads(rows).map((group) => ({
      ...group,
      tickets: group.nTags
        .map((tag) => ticketMap.get(tag))
        .filter((ticket): ticket is TicketInfo => Boolean(ticket)),
    }))
  }, [rows, ticketMap])

  const clienti = useMemo(() => {
    const set = new Set<string>()

    for (const group of threadGroups) {
      for (const ticket of group.tickets) {
        if (ticket.cliente) set.add(ticket.cliente)
      }
    }

    return Array.from(set).sort()
  }, [threadGroups])

  const assegnati = useMemo(() => {
    const map = new Map<string, string>()

    for (const group of threadGroups) {
      for (const ticket of group.tickets) {
        if (ticket.assegnato_id) {
          map.set(ticket.assegnato_id, ticket.assegnato || 'Senza nome')
        }
      }
    }

    return Array.from(map).sort((a, b) => a[1].localeCompare(b[1]))
  }, [threadGroups])

  const filteredGroups = useMemo(() => {
    return threadGroups.filter((group) => {
      const query = search.trim().toLowerCase()

      const testoEmail = group.emails
        .map(
          (email) =>
            `${email.subject || ''} ${getStoredEmailText(email)} ${
              email.from_email || ''
            }`
        )
        .join(' ')

      const testoNote = group.notes.map((note) => note.nota).join(' ')
      const clientiGruppo = group.tickets
        .map((ticket) => ticket.cliente || '')
        .join(' ')
      const assegnatiGruppo = group.tickets
        .map((ticket) => ticket.assegnato || '')
        .join(' ')

      const matchSearch =
        query === '' ||
        group.nome.toLowerCase().includes(query) ||
        group.nTags.join(' ').toLowerCase().includes(query) ||
        testoEmail.toLowerCase().includes(query) ||
        testoNote.toLowerCase().includes(query) ||
        clientiGruppo.toLowerCase().includes(query) ||
        assegnatiGruppo.toLowerCase().includes(query)

      // Un thread passa il filtro se ALMENO UNO dei suoi ticket lo soddisfa.
      const matchCliente =
        clienteFilter === 'tutti' ||
        group.tickets.some((ticket) => ticket.cliente === clienteFilter)

      const matchAssegnato =
        assegnatoFilter === 'tutti' ||
        group.tickets.some((ticket) => ticket.assegnato_id === assegnatoFilter)

      const matchOlderThanDate =
        !olderThanDateFilter ||
        (group.ultimaMail !== null &&
          new Date(group.ultimaMail) <
            new Date(`${olderThanDateFilter}T23:59:59`))

      return matchSearch && matchCliente && matchAssegnato && matchOlderThanDate
    })
  }, [threadGroups, search, clienteFilter, assegnatoFilter, olderThanDateFilter])

  const totalEmails = useMemo(
    () =>
      filteredGroups.reduce((totale, group) => totale + group.emails.length, 0),
    [filteredGroups]
  )

  const totalNotes = useMemo(
    () =>
      filteredGroups.reduce((totale, group) => totale + group.notes.length, 0),
    [filteredGroups]
  )

  const olderThanCount = useMemo(() => {
    if (!olderThanDateFilter) return 0

    return threadGroups.filter(
      (group) =>
        group.ultimaMail !== null &&
        new Date(group.ultimaMail) < new Date(`${olderThanDateFilter}T23:59:59`)
    ).length
  }, [threadGroups, olderThanDateFilter])

  /** Righe dei thread visibili: il riepilogo AI le rilegge lato server. */
  const riepilogoRowIds = useMemo(
    () => filteredGroups.flatMap((group) => group.rows.map((row) => String(row.id))),
    [filteredGroups]
  )

  const toggleGroup = (key: string) => {
    setOpenGroupKeys((prev) =>
      prev.includes(key)
        ? prev.filter((groupKey) => groupKey !== key)
        : [...prev, key]
    )
  }

  const deleteRow = async (rowId: string) => {
    const confermato = await confirmDialog({
      title: 'Eliminare questa riga?',
      message: 'La riga sparirà dal thread. L’operazione non si può annullare.',
      confirmLabel: 'Elimina riga',
      tone: 'danger',
    })
    if (!confermato) return

    const { data, error } = await supabase
      .from('mail_threads')
      .delete()
      .eq('id', rowId)
      .select('id')

    if (error) {
      console.error('Errore eliminazione mail_threads:', error)
      setErrore(error.message)
      return
    }

    if (!data || data.length === 0) {
      setErrore(
        'Nessuna riga eliminata: controlla le policy RLS DELETE su mail_threads.'
      )
      return
    }

    setRows((prev) => prev.filter((row) => row.id !== rowId))
  }

  const deleteGroup = async (group: ThreadGroupConTicket) => {
    const ids = group.rows.map((row) => row.id).filter(Boolean)

    if (ids.length === 0) return

    const elencoTicket = group.nTags.length
      ? `\n\nIl thread è collegato a: ${group.nTags.join(', ')}.`
      : ''

    const confermato = await confirmDialog({
      title: `Eliminare il thread "${group.nome}"?`,
      message:
        `Spariranno tutte le email e i collegamenti del thread.` +
        elencoTicket +
        `\n\nVerranno eliminate ${ids.length} righe. L'operazione non si può annullare.`,
      confirmLabel: 'Elimina thread',
      tone: 'danger',
    })

    if (!confermato) return

    const { data, error } = await supabase
      .from('mail_threads')
      .delete()
      .in('id', ids)
      .select('id')

    if (error) {
      console.error('Errore eliminazione gruppo thread:', error)
      setErrore(error.message)
      return
    }

    if (!data || data.length === 0) {
      setErrore(
        'Nessuna riga eliminata: controlla le policy RLS DELETE su mail_threads.'
      )
      return
    }

    setRows((prev) => prev.filter((row) => !ids.includes(row.id)))
    setOpenGroupKeys((prev) => prev.filter((key) => key !== group.key))
  }

  const deleteNote = async (rowId: string, noteId: string) => {
    const confermato = await confirmDialog({
      title: 'Eliminare questa nota?',
      message: 'La nota sparirà dal thread. L’operazione non si può annullare.',
      confirmLabel: 'Elimina nota',
      tone: 'danger',
    })
    if (!confermato) return

    const riga = rows.find((item) => item.id === rowId)
    if (!riga) return

    const noteAggiornate =
      riga.tread?.note?.filter((note) => note.id !== noteId) || []

    const treadAggiornato = {
      ...(riga.tread || {}),
      note: noteAggiornate,
    }

    const { error } = await supabase
      .from('mail_threads')
      .update({ tread: treadAggiornato })
      .eq('id', rowId)

    if (error) {
      console.error('Errore eliminazione nota:', error)
      setErrore(error.message)
      return
    }

    setRows((prev) =>
      prev.map((item) =>
        item.id === rowId ? { ...item, tread: treadAggiornato } : item
      )
    )
  }

  return (
    <AppPage
      title="Thread email"
      subtitle="Email raggruppate per thread, anche se collegate a più ticket o con l’oggetto cambiato da R:, I:, RE: o FW:."
      icon={<Mail size={20} />}
      maxWidth="full"
    >
      <div className="flex flex-col gap-4">
        <div className="ui-te-stats" aria-label="Conteggi">
          <span>
            <b>{filteredGroups.length}</b> thread
          </span>
          <span>
            <b>{totalEmails}</b> email
          </span>
          <span>
            <b>{totalNotes}</b> note
          </span>
          {olderThanDateFilter && (
            <span>
              <b>{olderThanCount}</b> senza risposta dal {formatDate(`${olderThanDateFilter}T12:00:00`)}
            </span>
          )}
        </div>

        <div className="ui-toolbar" role="toolbar" aria-label="Filtri">
          <label className="ui-pill-field ui-te-search">
            <span>Topic</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tema, testo, thread, note, n_tag…"
            />
          </label>

          <label className="ui-pill-field">
            <span>Cliente</span>
            <select value={clienteFilter} onChange={(e) => setClienteFilter(e.target.value)}>
              <option value="tutti">Tutti</option>
              {clienti.map((cliente) => (
                <option key={cliente} value={cliente}>
                  {cliente}
                </option>
              ))}
            </select>
          </label>

          <label className="ui-pill-field">
            <span>Assegnato</span>
            <select value={assegnatoFilter} onChange={(e) => setAssegnatoFilter(e.target.value)}>
              <option value="tutti">Tutti</option>
              {currentUserId && <option value={currentUserId}>I miei ticket</option>}
              {assegnati.map(([id, nome]) => (
                <option key={id} value={id}>
                  {nome}
                </option>
              ))}
            </select>
          </label>

          <label
            className="ui-pill-field"
            title="Mostra solo i thread con l'ultima mail più vecchia della data scelta"
          >
            <span>Ultima mail prima del</span>
            <input
              type="date"
              value={olderThanDateFilter}
              onChange={(e) => setOlderThanDateFilter(e.target.value)}
            />
          </label>

          {(search || clienteFilter !== 'tutti' || assegnatoFilter !== 'tutti' || olderThanDateFilter) && (
            <button
              type="button"
              className="ui-btn ui-btn-sm ui-btn-ghost"
              onClick={() => {
                setSearch('')
                setClienteFilter('tutti')
                setAssegnatoFilter('tutti')
                setOlderThanDateFilter('')
              }}
            >
              <X size={14} aria-hidden="true" />
              Azzera filtri
            </button>
          )}
        </div>

        <TopicRiepilogo
          rowIds={riepilogoRowIds}
          topic={search.trim()}
          cliente={clienteFilter === 'tutti' ? null : clienteFilter}
          threadCount={filteredGroups.length}
          emailCount={totalEmails}
        />

        {errore && (
          <div className="ui-banner" role="alert">
            {errore}
          </div>
        )}

        {loading ? (
          <div className="ui-empty" role="status">
            Caricamento thread…
          </div>
        ) : filteredGroups.length > 0 ? (
          <ul className="ui-te-list">
            {filteredGroups.map((group) => {
              const isGroupOpen = openGroupKeys.includes(group.key)
              const ultimaEmail = group.emails[group.emails.length - 1]
              const direzioneUltima = ultimaEmail?.direction === 'outbound' ? 'outbound' : 'inbound'
              const clientiGruppo = Array.from(
                new Set(group.tickets.map((ticket) => ticket.cliente).filter(Boolean) as string[])
              )
              const assegnatiGruppo = Array.from(
                new Set(group.tickets.map((ticket) => ticket.assegnato).filter(Boolean) as string[])
              )

              return (
                <li key={group.key} className="ui-card ui-te-thread" data-open={isGroupOpen || undefined}>
                  <div className="ui-te-head">
                    <button
                      type="button"
                      className="ui-te-toggle"
                      onClick={() => toggleGroup(group.key)}
                      aria-expanded={isGroupOpen}
                    >
                      <span className="ui-te-title">{group.nome}</span>
                      <span className="ui-te-sub">
                        {group.ultimaMail ? (
                          <>
                            {direzioneUltima === 'outbound' ? (
                              <ArrowUpRight size={13} aria-hidden="true" />
                            ) : (
                              <ArrowDownLeft size={13} aria-hidden="true" />
                            )}
                            Ultima {direzioneUltima === 'outbound' ? 'inviata' : 'ricevuta'} il{' '}
                            {formatDate(group.ultimaMail)}
                          </>
                        ) : (
                          'Nessuna mail importata'
                        )}
                        <span aria-hidden="true">·</span>
                        <MessageSquare size={12} aria-hidden="true" />
                        {group.emails.length} email
                        {group.notes.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <StickyNote size={12} aria-hidden="true" />
                            {group.notes.length} note
                          </>
                        )}
                        {assegnatiGruppo.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <User size={12} aria-hidden="true" />
                            {assegnatiGruppo.join(', ')}
                          </>
                        )}
                      </span>
                    </button>

                    <div className="ui-te-chips">
                      {group.nTags.length > 0 ? (
                        group.nTags.map((tag) => {
                          const ticket = group.tickets.find((item) => item.n_tag === tag)
                          return ticket?.id ? (
                            <Link key={tag} href={`/ticket/${ticket.id}`} className="ui-chip ui-chip-sm ui-ticket-chip" data-tone="link">
                              {tag}
                            </Link>
                          ) : (
                            <span key={tag} className="ui-chip ui-chip-sm" title="Nessun ticket con questo n_tag">
                              {tag}
                            </span>
                          )
                        })
                      ) : (
                        <span className="ui-chip ui-chip-sm">Nessun ticket</span>
                      )}
                      {clientiGruppo.map((cliente) => (
                        <span key={cliente} className="ui-chip ui-chip-sm" data-tone="honey">
                          <Briefcase size={11} aria-hidden="true" />
                          {cliente}
                        </span>
                      ))}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        className="ui-kc-icon ui-kc-icon-danger"
                        onClick={() => deleteGroup(group)}
                        title="Elimina il thread completo"
                        aria-label={`Elimina il thread ${group.nome}`}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="ui-kc-icon"
                        onClick={() => toggleGroup(group.key)}
                        aria-label={isGroupOpen ? 'Chiudi il thread' : 'Apri il thread'}
                      >
                        {isGroupOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
                      </button>
                    </div>
                  </div>

                  {isGroupOpen && (
                    <div className="ui-te-body">
                      <section aria-label="Email salvate">
                        <h3 className="ui-label m-0 mb-2 flex items-center gap-2">
                          <Mail size={13} aria-hidden="true" />
                          Email ({group.emails.length})
                        </h3>
                        {group.emails.length > 0 ? (
                          <ol className="ui-te-mails">
                            {group.emails.map((email) => (
                              <li key={email.uniqueId} className="ui-te-mail" data-dir={email.direction === 'outbound' ? 'out' : 'in'}>
                                <div className="ui-te-mail-h">
                                  <span className="ui-chip ui-chip-sm" data-tone={email.direction === 'outbound' ? 'link' : undefined}>
                                    {email.direction === 'outbound' ? (
                                      <ArrowUpRight size={11} aria-hidden="true" />
                                    ) : (
                                      <ArrowDownLeft size={11} aria-hidden="true" />
                                    )}
                                    {email.direction === 'outbound' ? 'Inviata' : 'Ricevuta'}
                                  </span>
                                  <span className="ui-meta">{formatDateTime(email.date)}</span>
                                  {email.from_email && <span className="ui-te-from">{email.from_email}</span>}
                                </div>
                                <p className="ui-te-mail-subj">{email.subject || group.nome}</p>
                                <div className="ui-te-mail-text">{getStoredEmailText(email)}</div>
                              </li>
                            ))}
                          </ol>
                        ) : (
                          <p className="ui-empty !p-6">Nessuna email importata per questo thread.</p>
                        )}
                      </section>

                      {group.linkRows.length > 0 && (
                        <section aria-label="Collegamenti thread">
                          <h3 className="ui-label m-0 mb-2 flex items-center gap-2">
                            <Tag size={13} aria-hidden="true" />
                            Collegamenti manuali
                          </h3>
                          <ul className="m-0 flex list-none flex-col gap-2 p-0">
                            {group.linkRows.map((link) => (
                              <li key={link.id} className="ui-tc-riga">
                                <span className="min-w-0 flex-1">
                                  <span className="ui-meta block text-sm">{link.n_tag || 'N/D'}</span>
                                  <span className="block text-[12px] text-[var(--ui-fg-2)]">
                                    Collegato a mano il {formatDateTime(link.linked_at || link.created_at)}
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  className="ui-kc-icon ui-kc-icon-danger"
                                  onClick={() => deleteRow(link.id)}
                                  title="Elimina collegamento"
                                  aria-label={`Elimina il collegamento a ${link.n_tag || 'N/D'}`}
                                >
                                  <Trash2 size={14} aria-hidden="true" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}

                      {group.notes.length > 0 && (
                        <section aria-label="Note associate">
                          <h3 className="ui-label m-0 mb-2 flex items-center gap-2">
                            <StickyNote size={13} aria-hidden="true" />
                            Note ({group.notes.length})
                          </h3>
                          <ul className="m-0 flex list-none flex-col gap-2 p-0">
                            {group.notes.map((note) => (
                              <li key={note.id} className="ui-te-note">
                                <div className="flex items-start gap-2">
                                  <span className="ui-meta flex-1 text-[12px] text-[var(--ui-fg-2)]">
                                    {formatDateTime(note.created_at)}
                                  </span>
                                  <button
                                    type="button"
                                    className="ui-kc-icon ui-kc-icon-danger"
                                    onClick={() => deleteNote(note.sourceRowId, note.id)}
                                    title="Elimina nota"
                                    aria-label="Elimina nota"
                                  >
                                    <Trash2 size={14} aria-hidden="true" />
                                  </button>
                                </div>
                                <div className="whitespace-pre-wrap text-sm leading-relaxed">{note.nota}</div>
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="ui-empty">
            <Inbox size={28} className="mx-auto mb-2 text-[var(--ui-fg-2)]" aria-hidden="true" />
            Nessun thread trovato con questi filtri.
          </div>
        )}
      </div>
    </AppPage>
  )
}
