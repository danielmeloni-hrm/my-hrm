'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

/**
 * Pannello di dettaglio da destra (fino a 520px): <dialog> modale con
 * focus intrappolato, chiusura con Esc, clic sullo sfondo e pulsante "Chiudi".
 */
export default function Drawer({
  open,
  onClose,
  eyebrow,
  title,
  children,
  footer,
  width = 520,
}: {
  open: boolean
  onClose: () => void
  /** Tipo e codice, ad esempio "Attività · TAG01551021". */
  eyebrow?: string
  title: string
  children: ReactNode
  footer?: ReactNode
  width?: number
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const ritorno = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return

    if (open && !d.open) {
      ritorno.current = document.activeElement as HTMLElement | null
      d.showModal()
    } else if (!open && d.open) {
      d.close()
      ritorno.current?.focus?.()
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      className="ui-drawer"
      aria-labelledby="ui-drawer-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      {open && (
        <div className="ui-drawer-panel" style={{ width: `min(${width}px, 100vw)` }}>
          <div className="ui-drawer-head">
            <div className="min-w-0 flex-1">
              {eyebrow && <p className="ui-eyebrow">{eyebrow}</p>}
              <h2 id="ui-drawer-title">{title}</h2>
            </div>
            <button type="button" className="ui-icon-btn" aria-label="Chiudi" onClick={onClose}>
              <X className="ui-icon" strokeWidth={1.5} aria-hidden />
            </button>
          </div>
          <div className="ui-drawer-body">{children}</div>
          {footer && <div className="ui-drawer-foot">{footer}</div>}
        </div>
      )}
    </dialog>
  )
}
