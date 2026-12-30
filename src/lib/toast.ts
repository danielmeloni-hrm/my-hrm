/**
 * Avvisi: pillola in basso al centro, letta dai lettori di schermo
 * (aria-live="polite") e chiusa da sola dopo circa 3 secondi.
 * Si usa da qualsiasi componente client: toast('Modifiche salvate.').
 * Il contenitore è <ToastHost /> nel layout principale.
 */

export type ToastTone = 'info' | 'error'

export type ToastDetail = {
  id: number
  message: string
  tone: ToastTone
}

export const TOAST_EVENT = 'myhrm:toast'

let contatore = 0

export function toast(message: string, tone: ToastTone = 'info') {
  if (typeof window === 'undefined' || !message) return
  contatore += 1
  window.dispatchEvent(
    new CustomEvent<ToastDetail>(TOAST_EVENT, {
      detail: { id: contatore, message, tone },
    })
  )
}
