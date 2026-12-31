/**
 * Blocchi HTML generati da un'altra AI (vedi docs/blocchi-ai.md):
 * regole condivise da API e interfaccia.
 */

export const NOME_BLOCCO = /^[a-z0-9][a-z0-9-]{1,59}$/
export const MAX_BYTE_BLOCCO = 2_000_000
export const MAX_BLOCCHI = 60

/** Un blocco più vecchio di così viene segnalato come "non aggiornato" (l'AI lo rigenera ogni ora). */
export const ORE_PRIMA_DI_AVVISARE = 2

/** Messaggio che il blocco manda per comunicare la sua altezza. */
export const MESSAGGIO_ALTEZZA = 'myhrm-blocco-altezza'

/**
 * Permessi del blocco: gli script girano, i link si aprono in una nuova
 * scheda, ma il blocco ha un'origine "opaca": non vede sessione, cookie né
 * localStorage di MyHRM. Stesso valore per l'iframe e per l'header CSP.
 */
export const SANDBOX_BLOCCO = 'allow-scripts allow-popups allow-popups-to-escape-sandbox'

export type InfoBlocco = {
  nome: string
  titolo: string
  descrizione: string | null
  aggiornato_il: string
  byte: number
  /** Tag del blocco (intestazione X-Tag); vuoto se la colonna non c'è ancora. */
  tag?: string[]
}

export const MAX_TAG = 8
export const MAX_LUNGHEZZA_TAG = 30

/** "Esselunga, GA4 ,job" -> ["Esselunga", "GA4", "job"]: senza doppioni, al massimo 8. */
export function leggiTag(testo: string | null | undefined): string[] {
  const visti = new Set<string>()
  const tag: string[] = []
  for (const parte of String(testo ?? '').split(',')) {
    const t = parte.replace(/\s+/g, ' ').trim().slice(0, MAX_LUNGHEZZA_TAG)
    if (!t || visti.has(t.toLowerCase())) continue
    visti.add(t.toLowerCase())
    tag.push(t)
    if (tag.length >= MAX_TAG) break
  }
  return tag
}

export function isNomeBlocco(v: unknown): v is string {
  return typeof v === 'string' && NOME_BLOCCO.test(v)
}

/** Ore trascorse dall'ultimo aggiornamento. */
export function oreDa(iso: string, adesso = Date.now()) {
  return (adesso - new Date(iso).getTime()) / 3_600_000
}
