/**
 * Censimento dei documenti annunciati via email con #DOC.
 *
 * Si leggono solo le email che:
 * - hanno #DOC nell'oggetto (dell'email o del thread);
 * - sono state inviate da un indirizzo @hrm.group;
 * - contengono il link a un documento (Drive, SharePoint, OneDrive, PDF,
 *   Word, Excel…). Le email senza documento non contano.
 * Un documento è "censito" se in documenti_operativi esiste una riga con lo
 * stesso link (stesso file Drive, stesso percorso SharePoint/OneDrive o
 * stesso URL).
 *
 * Solo funzioni pure: le query stanno nel componente.
 */

import { stripOutlookPrefixes } from '@/lib/mail-thread-utils'

export const TAG_DOC = '#DOC'
/** Domini dei mittenti ammessi: solo i documenti inviati da HRM. */
export const DOMINI_MITTENTE_DOC = ['hrm.group']
const TAG_DOC_REGEX = /#DOC(?![A-Z0-9_])/i

export type MailDoc = {
  id: string
  n_tag: string | null
  topic: string | null
  subject: string | null
  contenuto: string | null
  body_html: string | null
  emails: unknown
  from_email: string | null
  received_at: string | null
  sent_at: string | null
  data_invio: string | null
  created_at: string | null
}

export type DocumentoCensito = {
  id: string
  nome_evolutiva: string
  document_link: string | null
}

export type DocDaCensire = {
  /** Chiave di confronto (link normalizzato o nome). */
  chiave: string
  /** Link originale del documento. */
  link: string
  /** Nome proposto: l'oggetto della mail senza #DOC e prefissi. */
  nome: string
  oggetto: string
  data: string | null
  mittente: string | null
  n_tag: string | null
  /** Id delle mail che annunciano questo documento. */
  mailIds: string[]
}

export type EsitoCensimento = {
  /** Email con #DOC trovate. */
  mail: number
  /** Di queste, quelle inviate da @hrm.group con un documento: le sole considerate. */
  valide: number
  /** Documenti distinti annunciati. */
  annunciati: number
  censiti: number
  daCensire: DocDaCensire[]
}

export function haTagDoc(m: Pick<MailDoc, 'subject' | 'topic'>) {
  return TAG_DOC_REGEX.test(m.subject ?? '') || TAG_DOC_REGEX.test(m.topic ?? '')
}

/** Oggetto senza prefissi Outlook, senza #DOC e senza spazi doppi. */
export function nomeDaOggetto(oggetto: string) {
  return stripOutlookPrefixes(oggetto)
    .replace(/#DOC(?![A-Z0-9_])/gi, ' ')
    .replace(/\s*[-–:|]\s*$/, '')
    .replace(/^\s*[-–:|]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const HOST_DOCUMENTI = /(docs\.google\.com|drive\.google\.com|sharepoint\.com|onedrive\.live\.com|1drv\.ms|dropbox\.com|confluence|notion\.so|dev\.azure\.com|github\.com)/i
const ESTENSIONI_DOCUMENTI = /\.(pdf|docx?|xlsx?|pptx?|odt|ods|csv|vsdx?)(?:$|[?#])/i

/** Toglie i wrapper "safelinks" di Outlook e le entità HTML. */
function linkReale(url: string): string {
  let u = url.replace(/&amp;/g, '&').replace(/[.,;:)\]]+$/, '')
  try {
    const parsed = new URL(u)
    if (/safelinks\.protection\.outlook\.com$/i.test(parsed.hostname)) {
      const dentro = parsed.searchParams.get('url')
      if (dentro) u = dentro
    }
  } catch {
    // URL non valido: lo si lascia com'è e verrà scartato più avanti.
  }
  return u
}

/** Link a documenti trovati in un testo o HTML. */
export function estraiLinkDocumenti(testo: string): string[] {
  const trovati = new Set<string>()
  for (const m of testo.matchAll(/https?:\/\/[^\s"'<>]+/gi)) {
    const url = linkReale(m[0])
    try {
      const parsed = new URL(url)
      if (HOST_DOCUMENTI.test(parsed.hostname) || ESTENSIONI_DOCUMENTI.test(parsed.pathname)) {
        trovati.add(url)
      }
    } catch {
      // ignora
    }
  }
  return Array.from(trovati)
}

/**
 * Chiave di confronto di un link: lo stesso file deve dare la stessa chiave
 * anche se il link è stato copiato con parametri diversi (?usp=sharing, ecc.).
 */
export function chiaveLink(url: string | null | undefined): string | null {
  if (!url) return null
  const pulito = linkReale(url.trim())
  try {
    const u = new URL(pulito)
    const host = u.hostname.toLowerCase().replace(/^www\./, '')
    if (/(docs|drive)\.google\.com$/.test(host)) {
      const id = u.pathname.match(/\/d\/([\w-]{10,})/)?.[1] ?? u.searchParams.get('id')
      if (id) return `gdrive:${id}`
    }
    if (/sharepoint\.com$/.test(host)) {
      // Link a un file: ?sourcedoc={GUID} oppure il percorso del file.
      const guid = (u.searchParams.get('sourcedoc') ?? '').replace(/[{}]/g, '').toLowerCase()
      if (guid) return `sp:${guid}`
      const id = u.searchParams.get('id')
      if (id) return `sp:${decodeURIComponent(id).toLowerCase()}`
      return `sp:${host}${decodeURIComponent(u.pathname).toLowerCase().replace(/\/+$/, '')}`
    }
    return `${host}${decodeURIComponent(u.pathname).toLowerCase().replace(/\/+$/, '')}`
  } catch {
    return pulito.toLowerCase()
  }
}

/** Una singola email del thread, con i campi che servono qui. */
type Messaggio = { oggetto: string; mittente: string | null; testo: string; data: string | null }

const dominio = (email: string | null) => (email ?? '').trim().toLowerCase().split('@')[1] ?? ''
const daHrm = (email: string | null) => DOMINI_MITTENTE_DOC.includes(dominio(email))
const stringa = (v: unknown) => (typeof v === 'string' ? v : '')

/**
 * Le email di una riga di mail_threads: quelle salvate in `emails` (ognuna
 * col suo mittente), oppure la riga stessa se `emails` è vuoto.
 */
function messaggiDellaRiga(m: MailDoc): Messaggio[] {
  const oggettoRiga = (m.topic || m.subject || '').trim()
  const dataRiga = m.received_at || m.sent_at || m.data_invio || m.created_at

  const salvate = Array.isArray(m.emails)
    ? (m.emails.filter((e) => e && typeof e === 'object') as Record<string, unknown>[])
    : []

  if (salvate.length === 0) {
    return [
      {
        oggetto: oggettoRiga,
        mittente: m.from_email,
        testo: [m.contenuto ?? '', m.body_html ?? ''].join('\n'),
        data: dataRiga,
      },
    ]
  }

  return salvate.map((e) => ({
    oggetto: stringa(e.subject).trim() || oggettoRiga,
    mittente: stringa(e.from_email) || null,
    testo: [stringa(e.html), stringa(e.text), stringa(e.body_preview)].join('\n'),
    data: stringa(e.received_at) || stringa(e.sent_at) || dataRiga,
  }))
}

export function censisci(mail: MailDoc[], documenti: DocumentoCensito[]): EsitoCensimento {
  const linkCensiti = new Set<string>()
  for (const d of documenti) {
    const k = chiaveLink(d.document_link)
    if (k) linkCensiti.add(k)
  }

  const annunciati = new Map<string, DocDaCensire & { censito: boolean }>()
  const mailDoc = mail.filter(haTagDoc)
  let valide = 0

  for (const m of mailDoc) {
    const tagSulThread = haTagDoc(m)

    for (const msg of messaggiDellaRiga(m)) {
      // #DOC sull'email stessa o sul thread, mittente HRM, almeno un documento.
      if (!tagSulThread && !TAG_DOC_REGEX.test(msg.oggetto)) continue
      if (!daHrm(msg.mittente)) continue
      const link = estraiLinkDocumenti(msg.testo)
      if (link.length === 0) continue
      valide += 1

      const nome = nomeDaOggetto(msg.oggetto) || 'Documento senza titolo'

      for (const l of link) {
        const chiave = chiaveLink(l) ?? l
        const esistente = annunciati.get(chiave)
        if (esistente) {
          if (!esistente.mailIds.includes(m.id)) esistente.mailIds.push(m.id)
          // Si tiene l'email più recente per data, mittente e oggetto.
          if ((msg.data ?? '') > (esistente.data ?? '')) {
            esistente.data = msg.data
            esistente.mittente = msg.mittente
            esistente.oggetto = msg.oggetto
            esistente.nome = nome
            esistente.n_tag = m.n_tag ?? esistente.n_tag
          }
          continue
        }
        annunciati.set(chiave, {
          chiave,
          link: l,
          nome,
          oggetto: msg.oggetto,
          data: msg.data,
          mittente: msg.mittente,
          n_tag: m.n_tag,
          mailIds: [m.id],
          censito: linkCensiti.has(chiave),
        })
      }
    }
  }

  const tutti = Array.from(annunciati.values())
  const daCensire = tutti
    .filter((d) => !d.censito)
    .map(({ censito: _c, ...d }) => d)
    .sort((a, b) => (b.data ?? '').localeCompare(a.data ?? ''))

  return {
    mail: mailDoc.length,
    valide,
    annunciati: tutti.length,
    censiti: tutti.length - daCensire.length,
    daCensire,
  }
}
