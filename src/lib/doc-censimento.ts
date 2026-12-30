/**
 * Censimento dei documenti annunciati via email con #DOC.
 *
 * Ogni mail di mail_threads con #DOC nell'oggetto (o nel topic) annuncia
 * uno o più documenti. Un documento è "censito" se in documenti_operativi
 * esiste una riga con lo stesso link (stesso file Drive, stesso percorso
 * SharePoint/OneDrive o stesso URL). Per una mail senza link il confronto
 * si fa sul nome: l'oggetto ripulito deve contenere il nome dell'evolutiva
 * (o viceversa).
 *
 * Solo funzioni pure: le query stanno nel componente.
 */

import { stripOutlookPrefixes } from '@/lib/mail-thread-utils'

export const TAG_DOC = '#DOC'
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
  /** Link originale del documento, se la mail ne aveva uno. */
  link: string | null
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
  /** Mail #DOC lette. */
  mail: number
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

const confrontoNome = (v: string) =>
  v
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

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

function testoMail(m: MailDoc): string {
  const parti = [m.contenuto ?? '', m.body_html ?? '']
  if (Array.isArray(m.emails)) {
    for (const e of m.emails) {
      if (e && typeof e === 'object') {
        const r = e as Record<string, unknown>
        if (typeof r.html === 'string') parti.push(r.html)
        if (typeof r.text === 'string') parti.push(r.text)
      }
    }
  }
  return parti.join('\n')
}

const dataMail = (m: MailDoc) => m.received_at || m.sent_at || m.data_invio || m.created_at

export function censisci(mail: MailDoc[], documenti: DocumentoCensito[]): EsitoCensimento {
  const linkCensiti = new Set<string>()
  const nomiCensiti: string[] = []
  for (const d of documenti) {
    const k = chiaveLink(d.document_link)
    if (k) linkCensiti.add(k)
    const n = confrontoNome(d.nome_evolutiva ?? '')
    if (n.length >= 4) nomiCensiti.push(n)
  }

  const annunciati = new Map<string, DocDaCensire & { censito: boolean }>()
  const mailDoc = mail.filter(haTagDoc)

  for (const m of mailDoc) {
    const oggetto = (m.topic || m.subject || '').trim()
    const nome = nomeDaOggetto(oggetto) || 'Documento senza titolo'
    const link = estraiLinkDocumenti(testoMail(m))

    const voci: { chiave: string; link: string | null; censito: boolean }[] = link.length
      ? link.map((l) => {
          const k = chiaveLink(l) ?? l
          return { chiave: k, link: l, censito: linkCensiti.has(k) }
        })
      : (() => {
          const n = confrontoNome(nome)
          const censito = n.length >= 4 && nomiCensiti.some((c) => n.includes(c) || c.includes(n))
          return [{ chiave: `nome:${n}`, link: null, censito }]
        })()

    for (const v of voci) {
      const esistente = annunciati.get(v.chiave)
      if (esistente) {
        if (!esistente.mailIds.includes(m.id)) esistente.mailIds.push(m.id)
        // Si tiene la mail più recente per data, mittente e oggetto.
        if ((dataMail(m) ?? '') > (esistente.data ?? '')) {
          esistente.data = dataMail(m)
          esistente.mittente = m.from_email
          esistente.oggetto = oggetto
          esistente.nome = nome
          esistente.n_tag = m.n_tag ?? esistente.n_tag
        }
        continue
      }
      annunciati.set(v.chiave, {
        chiave: v.chiave,
        link: v.link,
        nome,
        oggetto,
        data: dataMail(m),
        mittente: m.from_email,
        n_tag: m.n_tag,
        mailIds: [m.id],
        censito: v.censito,
      })
    }
  }

  const tutti = Array.from(annunciati.values())
  const daCensire = tutti
    .filter((d) => !d.censito)
    .map(({ censito: _c, ...d }) => d)
    .sort((a, b) => (b.data ?? '').localeCompare(a.data ?? ''))

  return {
    mail: mailDoc.length,
    annunciati: tutti.length,
    censiti: tutti.length - daCensire.length,
    daCensire,
  }
}
