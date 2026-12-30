/**
 * Aggiornamento della Knowledge dalle fonti. Solo lato server.
 *
 * Per ogni fonte si confronta la versione attuale con l'ultima vista
 * (tabella knowledge_fonti_stato). Se è cambiata si prepara una PROPOSTA
 * (knowledge_proposte): la scheda cambia solo quando qualcuno la accetta.
 *
 * Fonti:
 * - Google Drive: le schede con un link Docs/Sheets/Slides/Drive. I file devono
 *   essere condivisi (lettura) con GOOGLE_SERVICE_ACCOUNT_EMAIL. Facoltativo:
 *   KNOWLEDGE_DRIVE_FOLDER_ID per proporre schede nuove dai file nuovi.
 * - Email: thread di mail_threads con #VRBL, #RLSC o #STDR nell'oggetto.
 * - GitHub: le schede con un link github.com. GITHUB_TOKEN per i repository privati.
 * - OneDrive/SharePoint: le schede con un link sharepoint.com. Servono
 *   MS_TENANT_ID, MS_CLIENT_ID e MS_CLIENT_SECRET (app Azure con
 *   Files.Read.All). Qui si segnala solo la nuova data: il testo dei file
 *   Office/PDF non viene letto.
 */

import { google } from 'googleapis'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { chiediAlModello } from '@/lib/ticket-mail-server'

export const TAG_EMAIL = ['#VRBL', '#RLSC', '#STDR']

/** Limiti per esecuzione: il resto passa all'esecuzione successiva. */
const MAX_CHIAMATE_AI = 8
const TEMPO_MAX_MS = 45_000
const MAX_TESTO_FONTE = 30_000
const MAX_THREAD_EMAIL = 6
const MAX_FILE_NUOVI = 3

type Scheda = {
  id: string
  tipo: string
  titolo: string
  sintesi: string
  contenuto: string
  parole_chiave: string
  cliente: string
  strumenti: string[]
  stato: string
  referente: string | null
  fonte: string | null
  url: string | null
  aggiornato_il: string | null
}

type CampiProposta = Partial<
  Pick<
    Scheda,
    'tipo' | 'titolo' | 'sintesi' | 'contenuto' | 'parole_chiave' | 'cliente' | 'strumenti' | 'stato' | 'referente' | 'fonte' | 'url' | 'aggiornato_il'
  >
>

export type EsitoFonte = {
  controllate: number
  cambiate: number
  proposte: number
  note: string[]
}

export type ReportSync = {
  iniziato: string
  durataMs: number
  completo: boolean
  drive: EsitoFonte
  email: EsitoFonte
  github: EsitoFonte
  onedrive: EsitoFonte
}

const nuovoEsito = (): EsitoFonte => ({ controllate: 0, cambiate: 0, proposte: 0, note: [] })

/* ------------------------------------------------------------------ */
/* Contesto di esecuzione: tempo e chiamate all'AI                     */
/* ------------------------------------------------------------------ */

class Budget {
  private inizio = Date.now()
  private chiamate = 0
  tempoFinito() {
    return Date.now() - this.inizio > TEMPO_MAX_MS
  }
  puoChiamareAI() {
    return this.chiamate < MAX_CHIAMATE_AI && !this.tempoFinito()
  }
  usaAI() {
    this.chiamate += 1
  }
  get durata() {
    return Date.now() - this.inizio
  }
}

/* ------------------------------------------------------------------ */
/* Stato delle fonti e proposte                                        */
/* ------------------------------------------------------------------ */

async function leggiStati(): Promise<Map<string, string | null>> {
  const { data, error } = await supabaseAdmin.from('knowledge_fonti_stato').select('chiave, ultima_versione')
  if (error) throw new Error(`knowledge_fonti_stato: ${error.message}`)
  return new Map((data ?? []).map((r: { chiave: string; ultima_versione: string | null }) => [r.chiave, r.ultima_versione]))
}

async function salvaStato(chiave: string, versione: string | null, dettaglio?: string) {
  const { error } = await supabaseAdmin.from('knowledge_fonti_stato').upsert({
    chiave,
    ultima_versione: versione,
    dettaglio: dettaglio ?? null,
    controllato_at: new Date().toISOString(),
  })
  if (error) console.error('Errore stato fonte knowledge:', chiave, error.message)
}

/** Crea la proposta o aggiorna quella ancora in attesa per la stessa fonte e scheda. */
async function salvaProposta(p: {
  scheda_id: string | null
  fonte_tipo: 'drive' | 'email' | 'github' | 'onedrive'
  fonte_rif: string
  fonte_titolo?: string | null
  fonte_url?: string | null
  fonte_modificata_il?: string | null
  proposta: CampiProposta
  motivo: string
}) {
  let q = supabaseAdmin
    .from('knowledge_proposte')
    .select('id')
    .eq('stato', 'in_attesa')
    .eq('fonte_tipo', p.fonte_tipo)
    .eq('fonte_rif', p.fonte_rif)
  q = p.scheda_id ? q.eq('scheda_id', p.scheda_id) : q.is('scheda_id', null)
  const { data: esistenti, error: errLettura } = await q.limit(1)
  if (errLettura) throw new Error(`knowledge_proposte: ${errLettura.message}`)

  const riga = {
    scheda_id: p.scheda_id,
    fonte_tipo: p.fonte_tipo,
    fonte_rif: p.fonte_rif,
    fonte_titolo: p.fonte_titolo ?? null,
    fonte_url: p.fonte_url ?? null,
    fonte_modificata_il: p.fonte_modificata_il ?? null,
    proposta: p.proposta,
    motivo: p.motivo,
    updated_at: new Date().toISOString(),
  }

  const { error } = esistenti && esistenti.length
    ? await supabaseAdmin.from('knowledge_proposte').update(riga).eq('id', esistenti[0].id)
    : await supabaseAdmin.from('knowledge_proposte').insert(riga)
  if (error) throw new Error(`knowledge_proposte: ${error.message}`)
}

/* ------------------------------------------------------------------ */
/* AI: confronto fra scheda e fonte                                    */
/* ------------------------------------------------------------------ */

const REGOLE_SCRITTURA = `Regole:
- Scrivi in italiano semplice e operativo, come nelle schede esistenti.
- Non inventare nulla: usa solo quello che c'è nella fonte e nella scheda.
- Il contenuto è in Markdown (elenchi numerati per i passaggi, **grassetto** per le etichette, \`codice\` per nomi tecnici).
- Mantieni ciò che nella scheda resta valido; cambia solo ciò che la fonte aggiorna o smentisce.
- Se la fonte contraddice la scheda senza chiarire, segnalalo nel contenuto con "**Da allineare:**".`

function tagliaTesto(testo: string) {
  return testo.length > MAX_TESTO_FONTE ? `${testo.slice(0, MAX_TESTO_FONTE)}\n[…testo troncato…]` : testo
}

function leggiJson<T>(testo: string): T | null {
  try {
    const pulito = testo.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
    return JSON.parse(pulito) as T
  } catch {
    return null
  }
}

type RispostaAggiornamento = {
  cambiato: boolean
  motivo: string
  scheda?: CampiProposta
}

/** Chiede all'AI se la fonte cambia la scheda e, se sì, la scheda aggiornata. */
async function proponiAggiornamento(
  scheda: Scheda,
  fonte: { tipo: string; titolo: string; data: string | null; testo: string },
  budget: Budget
): Promise<RispostaAggiornamento | null> {
  if (!budget.puoChiamareAI()) return null
  budget.usaAI()

  const prompt = `Sei il curatore della knowledge base del team tracciamenti di HRM.
Confronta la SCHEDA con la FONTE aggiornata e decidi se la scheda va cambiata.

${REGOLE_SCRITTURA}

Rispondi SOLO con JSON:
{"cambiato": true|false, "motivo": "una o due frasi su cosa è cambiato nella fonte", "scheda": {"titolo": "...", "sintesi": "...", "contenuto": "...", "stato": "...", "strumenti": ["..."], "parole_chiave": "...", "referente": "..."}}
Includi in "scheda" solo i campi da cambiare. Se la fonte non cambia nulla di rilevante: {"cambiato": false, "motivo": "..."}.
Valori ammessi per "stato": Attivo, Concordato, In valutazione, Da verificare, Da allineare, Incompleto.

SCHEDA (id ${scheda.id}, tipo ${scheda.tipo}, cliente ${scheda.cliente}):
${JSON.stringify(
  {
    titolo: scheda.titolo,
    sintesi: scheda.sintesi,
    contenuto: scheda.contenuto,
    stato: scheda.stato,
    strumenti: scheda.strumenti,
    parole_chiave: scheda.parole_chiave,
    referente: scheda.referente,
  },
  null,
  1
)}

FONTE (${fonte.tipo}: "${fonte.titolo}"${fonte.data ? `, modificata il ${fonte.data}` : ''}):
${tagliaTesto(fonte.testo)}`

  const risposta = leggiJson<RispostaAggiornamento>(await chiediAlModello(prompt, { json: true }))
  if (!risposta || typeof risposta.cambiato !== 'boolean') return null
  return risposta
}

type RispostaEmail = {
  azioni: Array<
    | { tipo: 'aggiorna'; scheda_id: string; motivo: string }
    | { tipo: 'nuova'; motivo: string; scheda: CampiProposta }
  >
}

/* ------------------------------------------------------------------ */
/* Schede                                                              */
/* ------------------------------------------------------------------ */

async function leggiSchede(): Promise<Scheda[]> {
  const { data, error } = await supabaseAdmin
    .from('knowledge')
    .select('id, tipo, titolo, sintesi, contenuto, parole_chiave, cliente, strumenti, stato, referente, fonte, url, aggiornato_il')
  if (error) throw new Error(`knowledge: ${error.message}`)
  return ((data ?? []) as Scheda[]).map((s) => ({ ...s, strumenti: Array.isArray(s.strumenti) ? s.strumenti : [] }))
}

const giorno = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null)

/* ------------------------------------------------------------------ */
/* Google Drive                                                        */
/* ------------------------------------------------------------------ */

function idFileDrive(url: string | null): string | null {
  if (!url) return null
  const m =
    url.match(/docs\.google\.com\/(?:document|spreadsheets|presentation)\/d\/([\w-]{20,})/) ||
    url.match(/drive\.google\.com\/file\/d\/([\w-]{20,})/) ||
    url.match(/drive\.google\.com\/open\?id=([\w-]{20,})/)
  return m ? m[1] : null
}

function clientDrive() {
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || !process.env.GOOGLE_PRIVATE_KEY) return null
  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      private_key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n').replace(/"/g, ''),
    },
    scopes: ['https://www.googleapis.com/auth/drive.readonly'],
  })
  return google.drive({ version: 'v3', auth })
}

const ESPORTA: Record<string, string> = {
  'application/vnd.google-apps.document': 'text/plain',
  'application/vnd.google-apps.spreadsheet': 'text/csv',
  'application/vnd.google-apps.presentation': 'text/plain',
}

async function testoFileDrive(
  drive: NonNullable<ReturnType<typeof clientDrive>>,
  fileId: string,
  mimeType: string
): Promise<string | null> {
  const formato = ESPORTA[mimeType]
  if (formato) {
    const res = await drive.files.export({ fileId, mimeType: formato }, { responseType: 'text' })
    return typeof res.data === 'string' ? res.data : String(res.data ?? '')
  }
  if (mimeType.startsWith('text/') || mimeType === 'application/json') {
    const res = await drive.files.get({ fileId, alt: 'media', supportsAllDrives: true }, { responseType: 'text' })
    return typeof res.data === 'string' ? res.data : String(res.data ?? '')
  }
  return null // PDF, Word, PowerPoint caricati: si segnala solo la nuova data
}

async function sincronizzaDrive(schede: Scheda[], stati: Map<string, string | null>, budget: Budget, esito: EsitoFonte) {
  const drive = clientDrive()
  if (!drive) {
    esito.note.push('Account di servizio Google non configurato.')
    return
  }

  // Un file può essere la fonte di più schede.
  const perFile = new Map<string, Scheda[]>()
  for (const s of schede) {
    const id = idFileDrive(s.url)
    if (id) perFile.set(id, [...(perFile.get(id) ?? []), s])
  }

  for (const [fileId, collegate] of perFile) {
    if (budget.tempoFinito()) {
      esito.note.push('Tempo esaurito: gli altri file al prossimo giro.')
      return
    }
    esito.controllate += 1
    const chiave = `drive:${fileId}`

    let meta: { modifiedTime?: string | null; name?: string | null; mimeType?: string | null; webViewLink?: string | null }
    try {
      const res = await drive.files.get({
        fileId,
        fields: 'modifiedTime, name, mimeType, webViewLink',
        supportsAllDrives: true,
      })
      meta = res.data
    } catch (err: unknown) {
      const codice = (err as { code?: number })?.code
      esito.note.push(
        codice === 404 || codice === 403
          ? `"${collegate[0].titolo}": file non condiviso con l'account di servizio.`
          : `"${collegate[0].titolo}": errore Drive ${codice ?? ''}.`
      )
      continue
    }

    const versione = meta.modifiedTime ?? null
    if (!versione || stati.get(chiave) === versione) continue

    // Cambiato rispetto all'ultima volta, oppure prima volta e più recente della scheda.
    const giornoFonte = giorno(versione)!
    const daVedere = collegate.filter((s) => stati.has(chiave) || !s.aggiornato_il || giornoFonte > s.aggiornato_il)
    if (daVedere.length === 0) {
      await salvaStato(chiave, versione, meta.name ?? undefined)
      continue
    }
    esito.cambiate += 1

    let testo: string | null = null
    try {
      testo = await testoFileDrive(drive, fileId, meta.mimeType ?? '')
    } catch (err) {
      console.error('Errore lettura file Drive:', fileId, err)
    }

    let completato = true
    for (const scheda of daVedere) {
      if (testo) {
        const r = await proponiAggiornamento(
          scheda,
          { tipo: 'Google Drive', titolo: meta.name ?? scheda.titolo, data: giornoFonte, testo },
          budget
        )
        if (!r) {
          completato = false // nessun budget AI: si riprova al prossimo giro
          continue
        }
        if (!r.cambiato) continue
        await salvaProposta({
          scheda_id: scheda.id,
          fonte_tipo: 'drive',
          fonte_rif: fileId,
          fonte_titolo: meta.name,
          fonte_url: meta.webViewLink ?? scheda.url,
          fonte_modificata_il: versione,
          proposta: { ...(r.scheda ?? {}), aggiornato_il: giornoFonte },
          motivo: r.motivo,
        })
      } else {
        await salvaProposta({
          scheda_id: scheda.id,
          fonte_tipo: 'drive',
          fonte_rif: fileId,
          fonte_titolo: meta.name,
          fonte_url: meta.webViewLink ?? scheda.url,
          fonte_modificata_il: versione,
          proposta: { aggiornato_il: giornoFonte },
          motivo: `Il file è stato modificato il ${giornoFonte}. Il suo testo non si legge in automatico: aprilo e verifica la scheda.`,
        })
      }
      esito.proposte += 1
    }

    if (completato) await salvaStato(chiave, versione, meta.name ?? undefined)
  }

  await fileNuoviDrive(drive, schede, stati, budget, esito, new Set(perFile.keys()))
}

/** File nuovi o modificati nella cartella del team, non ancora collegati a una scheda. */
async function fileNuoviDrive(
  drive: NonNullable<ReturnType<typeof clientDrive>>,
  schede: Scheda[],
  stati: Map<string, string | null>,
  budget: Budget,
  esito: EsitoFonte,
  collegati: Set<string>
) {
  const cartella = process.env.KNOWLEDGE_DRIVE_FOLDER_ID
  if (!cartella) return

  const chiave = `drive-cartella:${cartella}`
  const dal = stati.get(chiave) ?? new Date(Date.now() - 7 * 86400000).toISOString()
  const adesso = new Date().toISOString()

  // Cartella del team e sottocartelle di primo livello.
  const cartelle = [cartella]
  try {
    const sotto = await drive.files.list({
      q: `'${cartella}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
      fields: 'files(id)',
      pageSize: 100,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    })
    cartelle.push(...(sotto.data.files ?? []).map((f) => f.id!).filter(Boolean))
  } catch (err) {
    esito.note.push('Cartella Drive del team non leggibile: condividila con l\'account di servizio.')
    console.error('Errore cartella Drive knowledge:', err)
    return
  }

  const nuovi: { id: string; name: string; mimeType: string; modifiedTime: string; webViewLink: string }[] = []
  for (let i = 0; i < cartelle.length; i += 20) {
    const gruppo = cartelle.slice(i, i + 20).map((id) => `'${id}' in parents`).join(' or ')
    const res = await drive.files.list({
      q: `(${gruppo}) and modifiedTime > '${dal}' and trashed = false and mimeType != 'application/vnd.google-apps.folder'`,
      fields: 'files(id, name, mimeType, modifiedTime, webViewLink)',
      pageSize: 50,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    })
    for (const f of res.data.files ?? []) {
      if (f.id && !collegati.has(f.id) && ESPORTA[f.mimeType ?? '']) nuovi.push(f as (typeof nuovi)[number])
    }
  }

  const clienti = Array.from(new Set(schede.map((s) => s.cliente)))
  let tutti = true
  for (const f of nuovi.slice(0, MAX_FILE_NUOVI)) {
    if (!budget.puoChiamareAI()) {
      tutti = false
      break
    }
    esito.controllate += 1
    const testo = await testoFileDrive(drive, f.id, f.mimeType).catch(() => null)
    if (!testo) continue
    budget.usaAI()
    const r = leggiJson<{ utile: boolean; motivo: string; scheda?: CampiProposta }>(
      await chiediAlModello(
        `Sei il curatore della knowledge base del team tracciamenti di HRM.
Decidi se questo documento nuovo merita una scheda nella knowledge (procedure, flussi, guide, documenti operativi, riferimenti tecnici). Non sono utili: verbali generici, materiale amministrativo, bozze vuote.

${REGOLE_SCRITTURA}

Rispondi SOLO con JSON:
{"utile": true|false, "motivo": "...", "scheda": {"tipo": "Flusso|Procedura|Guida|Documento operativo|Riferimento|Repository", "titolo": "...", "sintesi": "...", "contenuto": "...", "cliente": "uno di: ${clienti.join(', ')}", "strumenti": ["..."], "stato": "Da verificare", "parole_chiave": "...", "referente": "..."}}

DOCUMENTO "${f.name}" (modificato il ${giorno(f.modifiedTime)}):
${tagliaTesto(testo)}`,
        { json: true }
      )
    )
    if (!r?.utile || !r.scheda?.titolo) continue
    await salvaProposta({
      scheda_id: null,
      fonte_tipo: 'drive',
      fonte_rif: f.id,
      fonte_titolo: f.name,
      fonte_url: f.webViewLink,
      fonte_modificata_il: f.modifiedTime,
      proposta: { ...r.scheda, url: f.webViewLink, fonte: `Google Drive, “${f.name}”`, aggiornato_il: giorno(f.modifiedTime)! },
      motivo: r.motivo,
    })
    esito.proposte += 1
  }
  if (nuovi.length > MAX_FILE_NUOVI) tutti = false
  if (tutti) await salvaStato(chiave, adesso)
  else esito.note.push('Altri file nuovi nella cartella del team al prossimo giro.')
}

/* ------------------------------------------------------------------ */
/* Email (#VRBL, #RLSC, #STDR)                                         */
/* ------------------------------------------------------------------ */

type RigaMail = {
  id: string
  subject: string | null
  contenuto: string | null
  data_invio: string | null
  received_at: string | null
  sent_at: string | null
  created_at: string | null
  from_email: string | null
  tread: string | null
}

const dataMail = (m: RigaMail) => m.received_at || m.sent_at || m.data_invio || m.created_at || ''

function oggettoBase(subject: string) {
  return subject.replace(/^\s*((re|r|fw|fwd|i)\s*:\s*)+/i, '').trim().toLowerCase()
}

async function sincronizzaEmail(schede: Scheda[], stati: Map<string, string | null>, budget: Budget, esito: EsitoFonte) {
  const chiaveGlobale = 'email:ultimo'
  const dal = stati.get(chiaveGlobale) ?? new Date(Date.now() - 14 * 86400000).toISOString()

  const filtro = TAG_EMAIL.map((t) => `subject.ilike.%${t}%`).join(',')
  const { data, error } = await supabaseAdmin
    .from('mail_threads')
    .select('id, subject, contenuto, data_invio, received_at, sent_at, created_at, from_email, tread')
    .or(filtro)
    .gte('created_at', dal)
    .order('created_at', { ascending: true })
    .limit(300)

  if (error) {
    esito.note.push(`Email non leggibili: ${error.message}`)
    return
  }

  // Raggruppa per thread.
  const thread = new Map<string, RigaMail[]>()
  for (const m of (data ?? []) as RigaMail[]) {
    const k = m.tread || oggettoBase(m.subject ?? m.id)
    thread.set(k, [...(thread.get(k) ?? []), m])
  }

  const catalogo = schede.map((s) => ({ id: s.id, cliente: s.cliente, tipo: s.tipo, titolo: s.titolo, sintesi: s.sintesi }))
  const clienti = Array.from(new Set(schede.map((s) => s.cliente)))
  let ultimoGestito = dal
  let interrotto = false

  for (const [k, messaggi] of Array.from(thread.entries()).slice(0, MAX_THREAD_EMAIL)) {
    if (!budget.puoChiamareAI()) {
      interrotto = true
      break
    }
    esito.controllate += 1
    messaggi.sort((a, b) => dataMail(a).localeCompare(dataMail(b)))
    const ultimo = messaggi[messaggi.length - 1]
    const versione = dataMail(ultimo)
    const chiave = `email:${k}`
    if (stati.get(chiave) === versione) {
      ultimoGestito = ultimo.created_at ?? ultimoGestito
      continue
    }
    esito.cambiate += 1

    const testo = messaggi
      .map((m) => `--- ${dataMail(m).slice(0, 16)} da ${m.from_email ?? '?'}\n${(m.contenuto ?? '').slice(0, 6000)}`)
      .join('\n\n')
    const oggetto = ultimo.subject ?? '(senza oggetto)'

    budget.usaAI()
    const classifica = leggiJson<RispostaEmail>(
      await chiediAlModello(
        `Sei il curatore della knowledge base del team tracciamenti di HRM.
Leggi il thread email e decidi se aggiorna schede esistenti o richiede una scheda nuova (un flusso concordato, una procedura, una decisione tecnica stabile). Ignora saluti, organizzazione di call e aggiornamenti di stato senza decisioni.

Rispondi SOLO con JSON: {"azioni": [ ... ]} con al massimo 2 azioni:
- {"tipo": "aggiorna", "scheda_id": "<id dal catalogo>", "motivo": "cosa cambia"}
- {"tipo": "nuova", "motivo": "...", "scheda": {"tipo": "Flusso|Procedura|Guida|Riferimento", "titolo": "...", "sintesi": "...", "contenuto": "...", "cliente": "uno di: ${clienti.join(', ')}", "strumenti": ["..."], "stato": "Da verificare", "parole_chiave": "...", "referente": "..."}}
Se il thread non cambia la knowledge: {"azioni": []}.

${REGOLE_SCRITTURA}

CATALOGO SCHEDE:
${JSON.stringify(catalogo)}

THREAD "${oggetto}":
${tagliaTesto(testo)}`,
        { json: true }
      )
    )

    if (!classifica || !Array.isArray(classifica.azioni)) {
      interrotto = true
      break
    }

    for (const azione of classifica.azioni.slice(0, 2)) {
      if (azione.tipo === 'nuova' && azione.scheda?.titolo) {
        await salvaProposta({
          scheda_id: null,
          fonte_tipo: 'email',
          fonte_rif: k,
          fonte_titolo: oggetto,
          fonte_modificata_il: versione || null,
          proposta: { ...azione.scheda, fonte: `Email “${oggetto}”`, aggiornato_il: giorno(versione) ?? undefined },
          motivo: azione.motivo,
        })
        esito.proposte += 1
      } else if (azione.tipo === 'aggiorna') {
        const scheda = schede.find((s) => s.id === azione.scheda_id)
        if (!scheda) continue
        const r = await proponiAggiornamento(
          scheda,
          { tipo: 'Email', titolo: oggetto, data: giorno(versione), testo },
          budget
        )
        if (!r) {
          interrotto = true
          break
        }
        if (!r.cambiato) continue
        await salvaProposta({
          scheda_id: scheda.id,
          fonte_tipo: 'email',
          fonte_rif: k,
          fonte_titolo: oggetto,
          fonte_modificata_il: versione || null,
          proposta: {
            ...(r.scheda ?? {}),
            fonte: scheda.fonte?.includes(oggetto) ? scheda.fonte : `${scheda.fonte ? `${scheda.fonte}; ` : ''}Email “${oggetto}”`,
            aggiornato_il: giorno(versione) ?? undefined,
          },
          motivo: r.motivo || azione.motivo,
        })
        esito.proposte += 1
      }
    }
    if (interrotto) break

    await salvaStato(chiave, versione, oggetto)
    ultimoGestito = ultimo.created_at ?? ultimoGestito
  }

  if (!interrotto && thread.size <= MAX_THREAD_EMAIL) {
    await salvaStato(chiaveGlobale, new Date().toISOString())
  } else {
    await salvaStato(chiaveGlobale, ultimoGestito)
    esito.note.push('Altri thread email al prossimo giro.')
  }
}

/* ------------------------------------------------------------------ */
/* GitHub                                                              */
/* ------------------------------------------------------------------ */

function rifGitHub(url: string | null) {
  if (!url) return null
  const m = url.match(/github\.com\/([\w.-]+)\/([\w.-]+)(?:\/blob\/([\w.-]+)\/(.+))?/)
  if (!m) return null
  return { owner: m[1], repo: m[2].replace(/\.git$/, ''), ramo: m[3] ?? null, percorso: m[4] ?? null }
}

async function chiamaGitHub(percorso: string, raw = false) {
  const intestazioni: Record<string, string> = {
    Accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json',
    'User-Agent': 'MyHRM-knowledge',
  }
  if (process.env.GITHUB_TOKEN) intestazioni.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`
  return fetch(`https://api.github.com${percorso}`, { headers: intestazioni, cache: 'no-store' })
}

async function sincronizzaGitHub(schede: Scheda[], stati: Map<string, string | null>, budget: Budget, esito: EsitoFonte) {
  for (const scheda of schede) {
    const rif = rifGitHub(scheda.url)
    if (!rif) continue
    if (budget.tempoFinito()) {
      esito.note.push('Tempo esaurito: gli altri repository al prossimo giro.')
      return
    }
    esito.controllate += 1

    const base = `/repos/${rif.owner}/${rif.repo}`
    const query = new URLSearchParams({ per_page: '1' })
    if (rif.percorso) query.set('path', rif.percorso)
    if (rif.ramo) query.set('sha', rif.ramo)
    const res = await chiamaGitHub(`${base}/commits?${query}`)
    if (!res.ok) {
      esito.note.push(
        res.status === 404 || res.status === 401
          ? `"${scheda.titolo}": repository non accessibile${process.env.GITHUB_TOKEN ? '' : ' (serve GITHUB_TOKEN per i privati)'}.`
          : `"${scheda.titolo}": errore GitHub ${res.status}.`
      )
      continue
    }
    const commit = ((await res.json()) as Array<{ sha: string; commit: { committer?: { date?: string }; message?: string } }>)[0]
    if (!commit) continue

    const chiave = `github:${rif.owner}/${rif.repo}${rif.percorso ? `/${rif.percorso}` : ''}`
    const data = giorno(commit.commit.committer?.date) ?? null
    if (stati.get(chiave) === commit.sha) continue
    if (!stati.has(chiave) && scheda.aggiornato_il && data && data <= scheda.aggiornato_il) {
      await salvaStato(chiave, commit.sha, data)
      continue
    }
    esito.cambiate += 1

    const file = rif.percorso
      ? await chiamaGitHub(`${base}/contents/${rif.percorso}${rif.ramo ? `?ref=${rif.ramo}` : ''}`, true)
      : await chiamaGitHub(`${base}/readme`, true)
    const testo = file.ok ? await file.text() : ''

    if (!testo) {
      await salvaProposta({
        scheda_id: scheda.id,
        fonte_tipo: 'github',
        fonte_rif: chiave,
        fonte_titolo: `${rif.repo}: ${commit.commit.message?.split('\n')[0] ?? 'nuovo commit'}`,
        fonte_url: scheda.url,
        fonte_modificata_il: commit.commit.committer?.date ?? null,
        proposta: { aggiornato_il: data ?? undefined },
        motivo: `Nuovo commit del ${data}: "${commit.commit.message?.split('\n')[0] ?? ''}". README non leggibile: verifica la scheda.`,
      })
      esito.proposte += 1
      await salvaStato(chiave, commit.sha, data ?? undefined)
      continue
    }

    const r = await proponiAggiornamento(
      scheda,
      {
        tipo: 'GitHub',
        titolo: `${rif.repo}${rif.percorso ? `/${rif.percorso}` : ' (README)'} — ultimo commit: ${commit.commit.message?.split('\n')[0] ?? ''}`,
        data,
        testo,
      },
      budget
    )
    if (!r) {
      esito.note.push('Limite di chiamate all\'AI raggiunto: gli altri repository al prossimo giro.')
      return
    }
    if (r.cambiato) {
      await salvaProposta({
        scheda_id: scheda.id,
        fonte_tipo: 'github',
        fonte_rif: chiave,
        fonte_titolo: `${rif.repo}${rif.percorso ? `/${rif.percorso}` : ''}`,
        fonte_url: scheda.url,
        fonte_modificata_il: commit.commit.committer?.date ?? null,
        proposta: { ...(r.scheda ?? {}), aggiornato_il: data ?? undefined },
        motivo: r.motivo,
      })
      esito.proposte += 1
    }
    await salvaStato(chiave, commit.sha, data ?? undefined)
  }
}

/* ------------------------------------------------------------------ */
/* OneDrive / SharePoint (Microsoft Graph)                             */
/* ------------------------------------------------------------------ */

async function tokenGraph(): Promise<string | null> {
  const { MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET } = process.env
  if (!MS_TENANT_ID || !MS_CLIENT_ID || !MS_CLIENT_SECRET) return null
  const res = await fetch(`https://login.microsoftonline.com/${MS_TENANT_ID}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: MS_CLIENT_ID,
      client_secret: MS_CLIENT_SECRET,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    }),
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Accesso a Microsoft non riuscito (${res.status})`)
  return ((await res.json()) as { access_token: string }).access_token
}

/** Indirizzo del file → identificativo "u!…" che Graph accetta in /shares. */
function idCondivisione(url: string) {
  return `u!${Buffer.from(url, 'utf8').toString('base64').replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-')}`
}

async function sincronizzaOneDrive(schede: Scheda[], stati: Map<string, string | null>, budget: Budget, esito: EsitoFonte) {
  const collegate = schede.filter((s) => s.url && /sharepoint\.com|onedrive\.live\.com|1drv\.ms/i.test(s.url))
  if (collegate.length === 0) return

  let token: string | null
  try {
    token = await tokenGraph()
  } catch (err) {
    esito.note.push(err instanceof Error ? err.message : 'Accesso a Microsoft non riuscito.')
    return
  }
  if (!token) {
    esito.note.push(`OneDrive non collegato: ${collegate.length} schede da controllare a mano (servono MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET).`)
    return
  }

  for (const scheda of collegate) {
    if (budget.tempoFinito()) {
      esito.note.push('Tempo esaurito: gli altri file OneDrive al prossimo giro.')
      return
    }
    esito.controllate += 1
    const url = scheda.url!
    const res = await fetch(
      `https://graph.microsoft.com/v1.0/shares/${idCondivisione(url)}/driveItem?$select=name,lastModifiedDateTime,webUrl`,
      { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
    )
    if (!res.ok) {
      esito.note.push(`"${scheda.titolo}": file OneDrive non raggiungibile (${res.status}).`)
      continue
    }
    const item = (await res.json()) as { name?: string; lastModifiedDateTime?: string; webUrl?: string }
    const versione = item.lastModifiedDateTime ?? null
    const chiave = `onedrive:${url}`
    if (!versione || stati.get(chiave) === versione) continue

    const data = giorno(versione)!
    if (stati.has(chiave) || !scheda.aggiornato_il || data > scheda.aggiornato_il) {
      esito.cambiate += 1
      await salvaProposta({
        scheda_id: scheda.id,
        fonte_tipo: 'onedrive',
        fonte_rif: url,
        fonte_titolo: item.name ?? scheda.titolo,
        fonte_url: item.webUrl ?? url,
        fonte_modificata_il: versione,
        proposta: { aggiornato_il: data },
        motivo: `Il file "${item.name ?? ''}" è stato modificato il ${data}. Il testo dei file OneDrive non si legge in automatico: aprilo e verifica la scheda.`,
      })
      esito.proposte += 1
    }
    await salvaStato(chiave, versione, item.name ?? undefined)
  }
}

/* ------------------------------------------------------------------ */
/* Esecuzione completa                                                 */
/* ------------------------------------------------------------------ */

export async function sincronizzaKnowledge(): Promise<ReportSync> {
  const budget = new Budget()
  const report: ReportSync = {
    iniziato: new Date().toISOString(),
    durataMs: 0,
    completo: true,
    drive: nuovoEsito(),
    email: nuovoEsito(),
    github: nuovoEsito(),
    onedrive: nuovoEsito(),
  }

  const schede = await leggiSchede()
  const stati = await leggiStati()

  const passi: [keyof Omit<ReportSync, 'iniziato' | 'durataMs' | 'completo'>, typeof sincronizzaDrive][] = [
    ['onedrive', sincronizzaOneDrive], // solo date: veloce
    ['github', sincronizzaGitHub],
    ['drive', sincronizzaDrive],
    ['email', sincronizzaEmail],
  ]

  for (const [nome, passo] of passi) {
    try {
      await passo(schede, stati, budget, report[nome])
    } catch (err) {
      console.error(`Errore sincronizzazione knowledge (${nome}):`, err)
      report[nome].note.push(err instanceof Error ? err.message : 'Errore imprevisto.')
    }
  }

  report.durataMs = budget.durata
  report.completo = !Object.values({ a: report.drive, b: report.email, c: report.github, d: report.onedrive }).some((e) =>
    e.note.some((n) => /prossimo giro/.test(n))
  )

  await salvaStato('sync:ultimo', report.iniziato, JSON.stringify(report))
  return report
}
