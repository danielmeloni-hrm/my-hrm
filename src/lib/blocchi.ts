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
}

export function isNomeBlocco(v: unknown): v is string {
  return typeof v === 'string' && NOME_BLOCCO.test(v)
}

/** Ore trascorse dall'ultimo aggiornamento. */
export function oreDa(iso: string, adesso = Date.now()) {
  return (adesso - new Date(iso).getTime()) / 3_600_000
}
