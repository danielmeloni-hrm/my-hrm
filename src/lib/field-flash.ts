/**
 * Flash verde sul bordo dei campi aggiornati da un'altra parte
 * (altre persone, altre schede, automatismi), arrivati in tempo reale.
 *
 * Nel markup si marca l'elemento con data-flash="nome_campo" (anche più
 * nomi separati da spazio). Dentro una scheda si può limitare la ricerca
 * con un contenitore, es. [data-flash-ticket="<id>"].
 *
 *   flashFields(["stato", "assignee"])
 *   flashFields(["titolo"], document.querySelector('[data-flash-ticket="42"]'))
 */

const DURATA_MS = 2200

/** Campi tecnici che cambiano a ogni salvataggio: non producono flash. */
const CAMPI_IGNORATI = new Set(['updated_at', 'created_at'])

function uguali(a: unknown, b: unknown) {
  if (a === b) return true
  if (a == null && b == null) return true
  try {
    return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  } catch {
    return false
  }
}

/** Nomi dei campi che differiscono tra due versioni di una riga. */
export function campiCambiati(
  prima: Record<string, unknown> | null | undefined,
  dopo: Record<string, unknown> | null | undefined,
  soloCampi?: string[]
): string[] {
  if (!prima || !dopo) return []
  const chiavi = soloCampi ?? Object.keys(dopo)
  return chiavi.filter(
    (k) => !CAMPI_IGNORATI.has(k) && k in dopo && !uguali(prima[k], dopo[k])
  )
}

/** Riavvia l'animazione di flash su un elemento. */
export function flashElement(el: Element | null | undefined) {
  if (!el || !(el instanceof HTMLElement)) return
  el.classList.remove('ui-flash')
  // Forza il ricalcolo dello stile per far ripartire l'animazione.
  void el.offsetWidth
  el.classList.add('ui-flash')
  const precedente = Number(el.dataset.flashTimer || 0)
  if (precedente) window.clearTimeout(precedente)
  const timer = window.setTimeout(() => {
    el.classList.remove('ui-flash')
    delete el.dataset.flashTimer
  }, DURATA_MS)
  el.dataset.flashTimer = String(timer)
}

/**
 * Fa lampeggiare gli elementi marcati con data-flash per i campi indicati.
 * Restituisce i campi che non hanno trovato nessun elemento.
 */
export function flashFields(fields: string[], root?: ParentNode | null): string[] {
  if (typeof document === 'undefined' || fields.length === 0) return fields
  const base: ParentNode = root ?? document
  const mancanti: string[] = []

  for (const campo of fields) {
    const trovati = base.querySelectorAll(`[data-flash~="${CSS.escape(campo)}"]`)
    if (trovati.length === 0) mancanti.push(campo)
    trovati.forEach((el) => flashElement(el))
  }

  return mancanti
}

/** Esegue il flash dopo il prossimo disegno (quando il valore nuovo è a schermo). */
export function flashFieldsDopoRender(fields: string[], root?: () => ParentNode | null) {
  if (typeof window === 'undefined' || fields.length === 0) return
  window.requestAnimationFrame(() =>
    window.requestAnimationFrame(() => {
      flashFields(fields, root ? root() : undefined)
    })
  )
}
