'use client'

import { useEffect, useRef, useState } from 'react'
import { DIALOG_EVENT, type DialogRequest } from '@/lib/dialogs'

/** Mostra i dialoghi richiesti con confirmDialog() e alertDialog(). */
export default function DialogHost() {
  const [coda, setCoda] = useState<DialogRequest[]>([])
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const ritornoFocus = useRef<HTMLElement | null>(null)

  const corrente = coda[0] ?? null

  useEffect(() => {
    const onRequest = (event: Event) => {
      const detail = (event as CustomEvent<DialogRequest>).detail
      if (!detail) return
      setCoda((prev) => [...prev, detail])
    }

    window.addEventListener(DIALOG_EVENT, onRequest)
    return () => window.removeEventListener(DIALOG_EVENT, onRequest)
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || !corrente) return

    if (!dialog.open) {
      ritornoFocus.current = document.activeElement as HTMLElement | null
      dialog.showModal()
    }

    // Per le azioni distruttive il focus parte da "Annulla".
    const target =
      corrente.kind === 'confirm' && corrente.tone === 'danger'
        ? cancelRef.current
        : confirmRef.current
    target?.focus()
  }, [corrente])

  const chiudi = (ok: boolean) => {
    if (!corrente) return
    corrente.resolve(ok)

    setCoda((prev) => {
      const resto = prev.slice(1)
      if (resto.length === 0) {
        dialogRef.current?.close()
        ritornoFocus.current?.focus?.()
      }
      return resto
    })
  }

  const danger = corrente?.tone === 'danger'

  return (
    <dialog
      ref={dialogRef}
      className="ui-dialog"
      aria-labelledby="ui-dialog-title"
      aria-describedby={corrente?.message ? 'ui-dialog-msg' : undefined}
      onCancel={(e) => {
        e.preventDefault()
        chiudi(false)
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) chiudi(false)
      }}
    >
      {corrente && (
        <div className="ui-modal">
          <h2 id="ui-dialog-title">{corrente.title}</h2>
          {corrente.message && (
            <p id="ui-dialog-msg" style={{ whiteSpace: 'pre-line' }}>
              {corrente.message}
            </p>
          )}
          <div className="ui-modal-actions">
            {corrente.kind === 'confirm' && (
              <button
                ref={cancelRef}
                type="button"
                className="ui-btn ui-btn-ghost"
                onClick={() => chiudi(false)}
              >
                {corrente.cancelLabel ?? 'Annulla'}
              </button>
            )}
            <button
              ref={confirmRef}
              type="button"
              className={`ui-btn ${danger ? 'ui-btn-danger-solid' : 'ui-btn-ink'}`}
              onClick={() => chiudi(true)}
            >
              {corrente.confirmLabel ?? (corrente.kind === 'confirm' ? 'Conferma' : 'Ho capito')}
            </button>
          </div>
        </div>
      )}
    </dialog>
  )
}
