/**
 * Voci della storia del ticket (storia_ticket):
 *   "[AAAA-MM-GG][CALL|VRBL|PING] testo"                  nota scritta a mano
 *   "[AAAA-MM-GG][MAILAI:c1,c2] [Nome thread] testo"     nota presa dalle email dall'AI
 * I codici identificano le email di origine e non vanno mostrati.
 * Le note dello stesso thread e dello stesso giorno stanno in una sola voce,
 * con i testi separati da " · ".
 */

export const MAILAI_FLAG = 'MAILAI'
export const SEPARATORE_NOTE = ' · '

const MAILAI_RE = /\[MAILAI(?::[a-f0-9,]+)?\]/g
const VOCE_MAILAI_RE = /^\[(\d{4}-\d{2}-\d{2})\]\[MAILAI:([a-f0-9,]+)\]\s*(?:\[([^\]]*)\]\s*)?([\s\S]*)$/

/** True se la voce è una nota presa dalle email dall'AI. */
export function isNotaDaEmail(testo: string): boolean {
  return /\[MAILAI(?::[a-f0-9,]+)?\]/.test(testo)
}

/** Toglie il marcatore MAILAI (e i suoi codici) dal testo da mostrare. */
export function senzaMarcatoreEmail(testo: string): string {
  return testo.replace(MAILAI_RE, '').replace(/\s{2,}/g, ' ').trim()
}

/** Codici delle email già trasformate in note. */
export function codiciEmailInStoria(storia: string[]): Set<string> {
  const codici = new Set<string>()
  for (const voce of storia) {
    for (const m of voce.matchAll(/\[MAILAI:([a-f0-9,]+)\]/g)) {
      for (const c of m[1].split(',')) if (c) codici.add(c)
    }
  }
  return codici
}

/** Nome del thread pulito: niente quadre, che chiudono il blocco. */
export function nomeThreadPulito(nome: string | null | undefined): string {
  return String(nome ?? '')
    .replace(/\[/g, '(')
    .replace(/\]/g, ')')
    .replace(/\s+/g, ' ')
    .trim()
}

export type NotaEmail = {
  data: string // AAAA-MM-GG
  thread: string | null
  codici: string[]
  testi: string[]
}

function parseNotaEmail(voce: string): NotaEmail | null {
  const m = voce.match(VOCE_MAILAI_RE)
  if (!m) return null
  const [, data, codici, thread, testo] = m
  return {
    data,
    thread: thread?.trim() || null,
    codici: codici.split(',').filter(Boolean),
    testi: testo
      .split(SEPARATORE_NOTE)
      .map((t) => t.trim())
      .filter(Boolean),
  }
}

function formatNotaEmail(n: NotaEmail): string {
  const thread = n.thread ? `[${nomeThreadPulito(n.thread)}] ` : ''
  return `[${n.data}][${MAILAI_FLAG}:${n.codici.join(',')}] ${thread}${n.testi.join(SEPARATORE_NOTE)}`
}

function ordina(voci: string[]) {
  return [...voci].sort((a, b) => {
    const dateA = a.match(/^\[(\d{4}-\d{2}-\d{2})\]/)?.[1] || ''
    const dateB = b.match(/^\[(\d{4}-\d{2}-\d{2})\]/)?.[1] || ''
    return dateA.localeCompare(dateB)
  })
}

/**
 * Riordina la storia unendo le note dalle email dello stesso thread e dello
 * stesso giorno. `threadPerCodice` completa le voci salvate senza il nome
 * del thread. Le note scritte a mano restano identiche.
 */
export function compattaStoria(
  storia: string[],
  nuove: NotaEmail[] = [],
  threadPerCodice: Map<string, string> = new Map()
): string[] {
  const altre: string[] = []
  const gruppi = new Map<string, NotaEmail>()

  const aggiungi = (n: NotaEmail) => {
    const thread = n.thread || n.codici.map((c) => threadPerCodice.get(c)).find(Boolean) || null
    const chiave = `${n.data}|${(thread ?? '').toLowerCase()}`
    const esistente = gruppi.get(chiave)

    if (!esistente) {
      gruppi.set(chiave, { data: n.data, thread, codici: [...n.codici], testi: [...n.testi] })
      return
    }

    for (const c of n.codici) if (!esistente.codici.includes(c)) esistente.codici.push(c)
    for (const t of n.testi) if (!esistente.testi.includes(t)) esistente.testi.push(t)
  }

  for (const voce of storia) {
    const nota = parseNotaEmail(voce)
    if (nota) aggiungi(nota)
    else altre.push(voce)
  }
  for (const n of nuove) aggiungi(n)

  return ordina([...altre, ...Array.from(gruppi.values()).map(formatNotaEmail)])
}
