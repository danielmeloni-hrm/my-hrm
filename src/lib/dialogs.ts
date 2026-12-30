/**
 * Dialoghi della pagina al posto di window.alert() e window.confirm().
 *
 *   if (!(await confirmDialog({ title: 'Eliminare la nota?', ... }))) return
 *   await alertDialog({ title: 'Salvataggio non riuscito', message: '...' })
 *
 * Il contenitore è <DialogHost /> nel layout principale: usa <dialog> con
 * showModal(), quindi focus intrappolato e chiusura con Esc.
 */

export type DialogOptions = {
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  /** "danger" per azioni distruttive: pulsante rosso. */
  tone?: 'default' | 'danger'
}

export type DialogRequest = DialogOptions & {
  kind: 'alert' | 'confirm'
  resolve: (ok: boolean) => void
}

export const DIALOG_EVENT = 'myhrm:dialog'

function apri(kind: DialogRequest['kind'], options: DialogOptions) {
  return new Promise<boolean>((resolve) => {
    if (typeof window === 'undefined') {
      resolve(false)
      return
    }

    window.dispatchEvent(
      new CustomEvent<DialogRequest>(DIALOG_EVENT, {
        detail: { ...options, kind, resolve },
      })
    )
  })
}

export function confirmDialog(options: DialogOptions) {
  return apri('confirm', options)
}

export async function alertDialog(options: DialogOptions | string) {
  const opts = typeof options === 'string' ? { title: options } : options
  await apri('alert', opts)
}
