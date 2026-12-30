/** Riepilogo AI delle email di un topic (pagina /topic_email): tipi condivisi client/server. */

export type VoceDaFare = { cosa: string; chi: string | null; entro: string | null; thread: string | null }
export type VoceChiusa = { cosa: string; quando: string | null; thread: string | null }
export type VoceDecisione = { decisione: string; chi: string | null; quando: string | null; thread: string | null }
export type VoceAttesa = { chi_aspetta: string; da_chi: string; cosa: string; da_quando: string | null; thread: string | null }
export type VoceData = { data: string; evento: string }

export type RiepilogoTopic = {
  recap: string
  da_fare: VoceDaFare[]
  chiuse: VoceChiusa[]
  decisioni: VoceDecisione[]
  attese: VoceAttesa[]
  rischi: string[]
  date: VoceData[]
}

export type RispostaRiepilogo = {
  ok: boolean
  message?: string | null
  riepilogo?: RiepilogoTopic | null
  thread?: number
  emailUsate?: number
  /** Thread esclusi perché oltre il limite (i più vecchi). */
  threadEsclusi?: number
  accorciate?: boolean
  generatedAt?: string
}

const testo = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') as Record<string, unknown>[] : [])

/** Normalizza la risposta del modello: campi mancanti → vuoti, mai valori inventati qui. */
export function normalizzaRiepilogo(grezzo: unknown): RiepilogoTopic | null {
  if (!grezzo || typeof grezzo !== 'object') return null
  const g = grezzo as Record<string, unknown>
  const recap = testo(g.recap)
  if (!recap) return null
  return {
    recap,
    da_fare: lista(g.da_fare)
      .map((x) => ({ cosa: testo(x.cosa) ?? '', chi: testo(x.chi), entro: testo(x.entro), thread: testo(x.thread) }))
      .filter((x) => x.cosa),
    chiuse: lista(g.chiuse)
      .map((x) => ({ cosa: testo(x.cosa) ?? '', quando: testo(x.quando), thread: testo(x.thread) }))
      .filter((x) => x.cosa),
    decisioni: lista(g.decisioni)
      .map((x) => ({ decisione: testo(x.decisione) ?? '', chi: testo(x.chi), quando: testo(x.quando), thread: testo(x.thread) }))
      .filter((x) => x.decisione),
    attese: lista(g.attese)
      .map((x) => ({
        chi_aspetta: testo(x.chi_aspetta) ?? '',
        da_chi: testo(x.da_chi) ?? '',
        cosa: testo(x.cosa) ?? '',
        da_quando: testo(x.da_quando),
        thread: testo(x.thread),
      }))
      .filter((x) => x.cosa && (x.chi_aspetta || x.da_chi)),
    rischi: Array.isArray(g.rischi) ? g.rischi.map(testo).filter((x): x is string => Boolean(x)) : [],
    date: lista(g.date)
      .map((x) => ({ data: testo(x.data) ?? '', evento: testo(x.evento) ?? '' }))
      .filter((x) => x.data && x.evento),
  }
}

/** Testo semplice del riepilogo, da copiare in una mail o in una nota. */
export function riepilogoInTesto(r: RiepilogoTopic, titolo: string) {
  const righe: string[] = [titolo, '', r.recap]
  const sez = (nome: string, voci: string[]) => {
    if (voci.length === 0) return
    righe.push('', nome, ...voci.map((v) => `- ${v}`))
  }
  sez('Cose da fare', r.da_fare.map((x) => [x.cosa, x.chi && `(${x.chi})`, x.entro && `entro ${x.entro}`].filter(Boolean).join(' ')))
  sez('Cose chiuse', r.chiuse.map((x) => [x.cosa, x.quando && `(${x.quando})`].filter(Boolean).join(' ')))
  sez('Decisioni', r.decisioni.map((x) => [x.decisione, x.chi && `— ${x.chi}`, x.quando && `(${x.quando})`].filter(Boolean).join(' ')))
  sez('Chi aspetta cosa', r.attese.map((x) => `${x.chi_aspetta || '?'} aspetta da ${x.da_chi || '?'}: ${x.cosa}${x.da_quando ? ` (dal ${x.da_quando})` : ''}`))
  sez('Rischi e punti aperti', r.rischi)
  sez('Date importanti', r.date.map((x) => `${x.data}: ${x.evento}`))
  return righe.join('\n')
}
