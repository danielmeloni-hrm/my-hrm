/**
 * Lettura delle righe del Task Manager (note di tipo "taskmanager") e,
 * al salvataggio, delle righe "- @CLIENTE #TAG" nelle note di testo.
 *
 * Sintassi di una riga:
 *   - @CLIENTE oppure @"Cliente con spazi"
 *   - #TAG (deve contenere almeno una lettera: "#2" resta testo)
 *   - "Titolo" (usato se manca il TAG)
 *   - (Stato) con uno degli stati del ticket, più "In lavorazione oggi"
 *   - [perc: 50%] oppure [perc: null]
 *   - (coll: gg/mm[/aaaa]) e (prod: gg/mm[/aaaa])
 *   - // testo escluso //
 * Le righe successive, fino alla prossima riga "- ", fanno parte della nota.
 */

import { STATO_TICKET_LIST } from '@/components/parametri_ticket/attivita'

export function normalizzaTesto(value: unknown) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

export const STATO_IN_LAVORAZIONE_OGGI = 'In lavorazione oggi'

/** Chiave normalizzata → stato da salvare nel ticket. */
const STATI_RICONOSCIUTI = new Map<string, string>([
  ...STATO_TICKET_LIST.map((s) => [normalizzaTesto(s), s] as [string, string]),
  [normalizzaTesto(STATO_IN_LAVORAZIONE_OGGI), 'In lavorazione'],
  // Varianti già in uso nelle note.
  [normalizzaTesto('In standby'), 'In stand-by'],
  [normalizzaTesto('Stand-by'), 'In stand-by'],
])

export function isTicketStartLine(line: string) {
  // "- testo" oppure "-@cliente" (trattino attaccato al cliente).
  return /^\s*-(\s+|(?=@))/.test(line)
}

export function rimuoviSegmentiIgnorati(value: string) {
  return value
    .replace(/\/\/[\s\S]*?\/\//g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Accetta gg/mm, gg/mm/aa, gg/mm/aaaa. */
export function isValidDate(dateStr: string) {
  const match = dateStr.trim().match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/)
  if (!match) return false

  const d = parseInt(match[1], 10)
  const m = parseInt(match[2], 10) - 1
  const y = match[3]
    ? match[3].length === 2
      ? 2000 + parseInt(match[3], 10)
      : parseInt(match[3], 10)
    : new Date().getFullYear()

  const date = new Date(y, m, d)
  return date.getFullYear() === y && date.getMonth() === m && date.getDate() === d
}

export function parseDateToISO(dateStr: string) {
  const parts = dateStr.trim().split('/')
  const d = parts[0].padStart(2, '0')
  const m = parts[1].padStart(2, '0')
  let y = parts[2] || new Date().getFullYear().toString()
  if (y.length === 2) y = `20${y}`
  return `${y}-${m}-${d}`
}

export interface RigaTask {
  clientName: string | null
  tag: string | null
  title: string | null
  /** Stato da salvare nel ticket, già nella forma dell'elenco stati. */
  stato: string | null
  /** true solo con "(In lavorazione oggi)". */
  inLavorazioneOggi: boolean
  /** undefined = non indicata; null = "[perc: null]". */
  percentuale_avanzamento?: number | null
  rilascio_in_collaudo?: string
  rilascio_in_produzione?: string
  /** Avvisi su parti scritte ma non valide (es. data errata). */
  avvisi: string[]
  /** Testo della prima riga senza le parti riconosciute. */
  testoPrimaRiga: string
}

/** Toglie dalla stringa solo la prima occorrenza indicata. */
function togliUna(testo: string, pezzo: string | null | undefined) {
  if (!pezzo) return testo
  const i = testo.indexOf(pezzo)
  return i === -1 ? testo : testo.slice(0, i) + ' ' + testo.slice(i + pezzo.length)
}

export function parseRigaTask(firstLine: string): RigaTask {
  let resto = firstLine.replace(/^\s*-\s*/, ' ')
  const avvisi: string[] = []

  // Cliente: la @ deve stare a inizio parola, così gli indirizzi email
  // (mario@azienda.it) restano nel testo.
  let clientName: string | null = null
  const clienteQuoted = resto.match(/(?:^|\s)(@"([^"]+)")/)
  const clienteSemplice = resto.match(/(?:^|\s)(@([^\s"]+))/)
  if (clienteQuoted) {
    clientName = clienteQuoted[2].trim()
    resto = togliUna(resto, clienteQuoted[1])
  } else if (clienteSemplice) {
    clientName = clienteSemplice[2].trim()
    resto = togliUna(resto, clienteSemplice[1])
  }

  // TAG: "#" a inizio parola e almeno una lettera ("#2" resta testo).
  let tag: string | null = null
  const tagMatch = resto.match(/(?:^|\s)(#((?=[\w-]*[A-Za-z])[\w-]+))/)
  if (tagMatch) {
    tag = tagMatch[2].trim().toUpperCase()
    resto = togliUna(resto, tagMatch[1])
  }

  // Titolo: il primo testo tra virgolette dopo aver tolto il cliente.
  let title: string | null = null
  const titleMatch = resto.match(/"([^"]*)"/)
  if (titleMatch) {
    title = titleMatch[1].trim() || null
    resto = togliUna(resto, titleMatch[0])
  }

  // Stato: la prima parentesi che contiene uno stato riconosciuto.
  let stato: string | null = null
  let inLavorazioneOggi = false
  for (const m of resto.matchAll(/\(([^)]+)\)/g)) {
    const chiave = normalizzaTesto(m[1])
    const valore = STATI_RICONOSCIUTI.get(chiave)
    if (valore) {
      stato = valore
      inLavorazioneOggi = chiave === normalizzaTesto(STATO_IN_LAVORAZIONE_OGGI)
      resto = togliUna(resto, m[0])
      break
    }
  }

  let percentuale_avanzamento: number | null | undefined = undefined
  const percMatch = resto.match(/\[perc:\s*([^\]]*)\]/i)
  if (percMatch) {
    const raw = percMatch[1].trim().toLowerCase()
    if (raw === 'null') {
      percentuale_avanzamento = null
    } else {
      const num = parseInt(raw.replace('%', ''), 10)
      if (!isNaN(num) && num >= 0 && num <= 100) percentuale_avanzamento = num
      else avvisi.push(`Percentuale non valida: "${percMatch[1].trim()}"`)
    }
    resto = togliUna(resto, percMatch[0])
  }

  let rilascio_in_collaudo: string | undefined
  const collMatch = resto.match(/\(coll:\s*([^)]*)\)/i)
  if (collMatch) {
    if (isValidDate(collMatch[1])) rilascio_in_collaudo = parseDateToISO(collMatch[1])
    else avvisi.push(`Data collaudo non valida: "${collMatch[1].trim()}"`)
    resto = togliUna(resto, collMatch[0])
  }

  let rilascio_in_produzione: string | undefined
  const prodMatch = resto.match(/\(prod:\s*([^)]*)\)/i)
  if (prodMatch) {
    if (isValidDate(prodMatch[1])) rilascio_in_produzione = parseDateToISO(prodMatch[1])
    else avvisi.push(`Data produzione non valida: "${prodMatch[1].trim()}"`)
    resto = togliUna(resto, prodMatch[0])
  }

  return {
    clientName,
    tag,
    title,
    stato,
    inLavorazioneOggi,
    percentuale_avanzamento,
    rilascio_in_collaudo,
    rilascio_in_produzione,
    avvisi,
    testoPrimaRiga: rimuoviSegmentiIgnorati(resto),
  }
}

/** Nota completa: prima riga ripulita + righe successive fino al prossimo "- ". */
export function notaDelBlocco(lines: string[], startIndex: number, testoPrimaRiga: string) {
  const righe: string[] = []
  if (testoPrimaRiga) righe.push(testoPrimaRiga)
  for (let i = startIndex + 1; i < lines.length; i++) {
    if (isTicketStartLine(lines[i])) break
    const riga = rimuoviSegmentiIgnorati(lines[i].trim())
    if (riga) righe.push(riga)
  }
  return righe.join('\n')
}

/**
 * Campi del ticket da aggiornare: solo quelli scritti nella riga.
 * Stato e "in lavorazione ora" cambiano solo se lo stato è indicato.
 */
export function aggiornamentiDaRiga(riga: RigaTask, nota: string) {
  const updates: Record<string, unknown> = { note: nota || null }
  if (riga.stato) {
    updates.stato = riga.stato
    updates.in_lavorazione_ora = riga.inLavorazioneOggi
  }
  if (riga.percentuale_avanzamento !== undefined) {
    updates.percentuale_avanzamento = riga.percentuale_avanzamento
  }
  if (riga.rilascio_in_collaudo !== undefined) {
    updates.rilascio_in_collaudo = riga.rilascio_in_collaudo
  }
  if (riga.rilascio_in_produzione !== undefined) {
    updates.rilascio_in_produzione = riga.rilascio_in_produzione
  }
  return updates
}
