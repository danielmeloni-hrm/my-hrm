/**
 * Permessi, ferie e malattia (tabella richieste_assenza).
 * Stesse regole del vecchio "Prospetto Ferie": simboli F, PMn, PPn, P, M,
 * conteggi a giorni lavorativi (niente sabato e domenica). In più si
 * saltano le festività nazionali italiane.
 */

export type TipoAssenza = 'F' | 'PM' | 'PP' | 'P' | 'M'
export type StatoAssenza = 'in_attesa' | 'approvata' | 'rifiutata'

export type RichiestaAssenza = {
  id: string
  profilo_id: string
  tipo: TipoAssenza
  data_inizio: string // AAAA-MM-GG
  data_fine: string
  ora_inizio: string | null // HH:MM[:SS]
  ora_fine: string | null
  ore: number | null
  note: string | null
  stato: StatoAssenza
  approvata_da: string | null
  approvata_il: string | null
  created_at: string
}

export const TIPI_ASSENZA: Record<
  TipoAssenza,
  { nome: string; unita: 'giorni' | 'ore'; tono: 'work' | 'warn' | 'ok' | 'danger' | 'idle' }
> = {
  F: { nome: 'Ferie', unita: 'giorni', tono: 'work' },
  PM: { nome: 'Permesso mattutino', unita: 'ore', tono: 'warn' },
  PP: { nome: 'Permesso pomeridiano', unita: 'ore', tono: 'warn' },
  P: { nome: 'Permesso giornaliero', unita: 'giorni', tono: 'ok' },
  M: { nome: 'Malattia', unita: 'giorni', tono: 'danger' },
}

export const ORDINE_TIPI: TipoAssenza[] = ['F', 'PM', 'PP', 'P', 'M']

export const STATI_ASSENZA: Record<StatoAssenza, string> = {
  in_attesa: 'In attesa',
  approvata: 'Approvata',
  rifiutata: 'Rifiutata',
}

/** Orari predefiniti, come nel vecchio script del calendario. */
export const ORARI_PREDEFINITI: Partial<Record<TipoAssenza, [string, string]>> = {
  PM: ['09:00', '13:00'],
  PP: ['14:00', '18:00'],
}

/* ---------------- date ---------------- */

export function dataLocale(iso: string): Date {
  const [a, m, g] = iso.slice(0, 10).split('-').map(Number)
  return new Date(a, (m || 1) - 1, g || 1)
}

export function isoGiorno(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function pasqua(anno: number): Date {
  // Algoritmo di Meeus/Jones/Butcher
  const a = anno % 19
  const b = Math.floor(anno / 100)
  const c = anno % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mese = Math.floor((h + l - 7 * m + 114) / 31)
  const giorno = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(anno, mese - 1, giorno)
}

const cacheFestivi = new Map<number, Set<string>>()

/** Festività nazionali italiane dell'anno (AAAA-MM-GG). */
export function festiviItaliani(anno: number): Set<string> {
  const salvati = cacheFestivi.get(anno)
  if (salvati) return salvati

  const fissi = ['01-01', '01-06', '04-25', '05-01', '06-02', '08-15', '11-01', '12-08', '12-25', '12-26']
  const set = new Set(fissi.map((md) => `${anno}-${md}`))
  const pasquetta = pasqua(anno)
  pasquetta.setDate(pasquetta.getDate() + 1)
  set.add(isoGiorno(pasquetta))
  cacheFestivi.set(anno, set)
  return set
}

export function isWeekend(d: Date) {
  return d.getDay() === 0 || d.getDay() === 6
}

export function isFestivo(d: Date) {
  return festiviItaliani(d.getFullYear()).has(isoGiorno(d))
}

export function isLavorativo(d: Date) {
  return !isWeekend(d) && !isFestivo(d)
}

/** Giorni lavorativi fra due date, estremi compresi. */
export function giorniLavorativi(da: string, a: string): string[] {
  const giorni: string[] = []
  const d = dataLocale(da)
  const fine = dataLocale(a)
  let guardia = 0
  while (d <= fine && guardia < 400) {
    if (isLavorativo(d)) giorni.push(isoGiorno(d))
    d.setDate(d.getDate() + 1)
    guardia += 1
  }
  return giorni
}

/* ---------------- ore e simboli ---------------- */

export function oraBreve(t: string | null | undefined) {
  return t ? t.slice(0, 5) : ''
}

/** Ore del permesso: il campo ore o, se manca, la differenza fra gli orari. */
export function oreRichiesta(r: Pick<RichiestaAssenza, 'ore' | 'ora_inizio' | 'ora_fine'>): number | null {
  if (r.ore != null) return Number(r.ore)
  if (!r.ora_inizio || !r.ora_fine) return null
  const [h1, m1] = r.ora_inizio.split(':').map(Number)
  const [h2, m2] = r.ora_fine.split(':').map(Number)
  const minuti = h2 * 60 + m2 - (h1 * 60 + m1)
  return minuti > 0 ? Math.round((minuti / 60) * 10) / 10 : null
}

/** Simbolo del prospetto: F, PM2, PP4, P, M. */
export function simbolo(r: Pick<RichiestaAssenza, 'tipo' | 'ore' | 'ora_inizio' | 'ora_fine'>) {
  if (r.tipo === 'PM' || r.tipo === 'PP') {
    const ore = oreRichiesta(r)
    return `${r.tipo}${ore != null ? String(ore).replace('.', ',') : ''}`
  }
  return r.tipo
}

/** Quantità della richiesta nella sua unità (giorni lavorativi o ore). */
export function quantita(r: RichiestaAssenza): number {
  const giorni = giorniLavorativi(r.data_inizio, r.data_fine).length
  if (TIPI_ASSENZA[r.tipo].unita === 'ore') return (oreRichiesta(r) ?? 0) * giorni
  return giorni
}

export function formatQuantita(tipo: TipoAssenza, n: number) {
  const valore = String(Math.round(n * 10) / 10).replace('.', ',')
  if (TIPI_ASSENZA[tipo].unita === 'ore') return `${valore} h`
  return `${valore} ${n === 1 ? 'giorno' : 'giorni'}`
}

/** Totali per persona e tipo, solo richieste approvate dell'anno indicato. */
export function totaliAnnui(richieste: RichiestaAssenza[], anno: number) {
  const totali = new Map<string, Record<TipoAssenza, number>>()
  const vuoto = (): Record<TipoAssenza, number> => ({ F: 0, PM: 0, PP: 0, P: 0, M: 0 })

  for (const r of richieste) {
    if (r.stato !== 'approvata') continue
    const giorni = giorniLavorativi(r.data_inizio, r.data_fine).filter((g) => g.startsWith(`${anno}-`))
    if (giorni.length === 0) continue

    const t = totali.get(r.profilo_id) ?? vuoto()
    const perGiorno = TIPI_ASSENZA[r.tipo].unita === 'ore' ? oreRichiesta(r) ?? 0 : 1
    t[r.tipo] += perGiorno * giorni.length
    totali.set(r.profilo_id, t)
  }

  return totali
}
