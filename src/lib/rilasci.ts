/**
 * Rilasci di un ticket (A2).
 *
 * Arrivano da due fonti:
 * - i campi del ticket rilascio_in_produzione / rilascio_in_collaudo (una
 *   data per ambiente, come prima);
 * - le note della storia attività con il tag RILASCIO, scritto accanto a
 *   CALL / VRBL / PING: "[2026-11-18][CALL|RIL-PROD] testo".
 *   Un ticket può così avere più rilasci nello stesso ambiente.
 *
 * Calendario rilasci e Home usano entrambe le fonti; un rilascio presente
 * in tutte e due (stessa data e ambiente) conta una volta sola.
 */

export type AmbienteRilascio = 'PROD' | 'COLLAUDO' | 'SVIL'

export const AMBIENTI_RILASCIO: { id: AmbienteRilascio; flag: string; nome: string; breve: string }[] = [
  { id: 'PROD', flag: 'RIL-PROD', nome: 'Produzione', breve: 'Prod' },
  { id: 'COLLAUDO', flag: 'RIL-COLL', nome: 'Collaudo', breve: 'Collaudo' },
  { id: 'SVIL', flag: 'RIL-SVIL', nome: 'Sviluppo', breve: 'Svil.' },
]

const PER_FLAG = new Map(AMBIENTI_RILASCIO.map((a) => [a.flag, a.id]))
const FLAG_PER_AMBIENTE = new Map(AMBIENTI_RILASCIO.map((a) => [a.id, a.flag]))

/** Flag noti nel gruppo dopo la data: CALL, VRBL, PING e i tag di rilascio. */
export const FLAG_STORIA_RE = /\[((?:CALL|VRBL|PING|RIL-PROD|RIL-COLL|RIL-SVIL)(?:\|(?:CALL|VRBL|PING|RIL-PROD|RIL-COLL|RIL-SVIL))*)\]/

export type Rilascio = {
  ticketId: string
  data: string // AAAA-MM-GG
  ambiente: AmbienteRilascio
  fonte: 'campo' | 'nota'
  /** Testo della nota, se il rilascio viene dalla storia. */
  testo?: string
  /** Posizione della nota in storia_ticket. */
  indice?: number
}

type VoceStoria = { data: string; flags: string[]; testo: string; resto: string }

/** Scompone "[AAAA-MM-GG][FLAG|FLAG] testo". */
export function parseVoceStoria(voce: string): VoceStoria | null {
  const m = voce.match(/^\[(\d{4}-\d{2}-\d{2})\]([\s\S]*)$/)
  if (!m) return null
  const resto = m[2]
  const f = resto.match(new RegExp('^' + FLAG_STORIA_RE.source))
  const flags = f ? f[1].split('|') : []
  const testo = (f ? resto.slice(f[0].length) : resto).trim()
  return { data: m[1], flags, testo, resto }
}

/** Ambiente di rilascio di una voce della storia, se ha il tag. */
export function ambienteVoce(voce: string): AmbienteRilascio | null {
  const v = parseVoceStoria(voce)
  if (!v) return null
  for (const f of v.flags) {
    const a = PER_FLAG.get(f)
    if (a) return a
  }
  return null
}

/** Imposta o toglie il tag di rilascio di una voce, lasciando gli altri flag. */
export function conTagRilascio(voce: string, ambiente: AmbienteRilascio | null): string {
  const v = parseVoceStoria(voce)
  if (!v) return voce
  const flags = v.flags.filter((f) => !PER_FLAG.has(f))
  if (ambiente) flags.push(FLAG_PER_AMBIENTE.get(ambiente)!)
  return `[${v.data}]${flags.length ? `[${flags.join('|')}]` : ''} ${v.testo}`
}

/** Flag del gruppo per una nota nuova (CALL/VRBL/PING + rilascio). */
export function flagRilascio(ambiente: AmbienteRilascio | '' | null): string | null {
  return ambiente ? FLAG_PER_AMBIENTE.get(ambiente) ?? null : null
}

type TicketConRilasci = {
  id: string | number
  rilascio_in_produzione?: string | null
  rilascio_in_collaudo?: string | null
  storia_ticket?: unknown
}

/** Tutti i rilasci di un ticket, da campi e note, senza doppioni. */
export function rilasciTicket(t: TicketConRilasci): Rilascio[] {
  const id = String(t.id)
  const out: Rilascio[] = []
  const visti = new Set<string>()
  const aggiungi = (r: Rilascio) => {
    const chiave = `${r.data}|${r.ambiente}`
    if (visti.has(chiave)) return
    visti.add(chiave)
    out.push(r)
  }

  const prod = (t.rilascio_in_produzione ?? '').slice(0, 10)
  const coll = (t.rilascio_in_collaudo ?? '').slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(prod)) aggiungi({ ticketId: id, data: prod, ambiente: 'PROD', fonte: 'campo' })
  if (/^\d{4}-\d{2}-\d{2}$/.test(coll)) aggiungi({ ticketId: id, data: coll, ambiente: 'COLLAUDO', fonte: 'campo' })

  const storia = Array.isArray(t.storia_ticket) ? (t.storia_ticket as unknown[]) : []
  storia.forEach((voce, indice) => {
    if (typeof voce !== 'string') return
    const ambiente = ambienteVoce(voce)
    if (!ambiente) return
    const v = parseVoceStoria(voce)!
    aggiungi({ ticketId: id, data: v.data, ambiente, fonte: 'nota', testo: v.testo, indice })
  })

  return out
}

/** Rilasci di un elenco di ticket. */
export function rilasciDaTicket(tickets: TicketConRilasci[]): Rilascio[] {
  return tickets.flatMap(rilasciTicket)
}
