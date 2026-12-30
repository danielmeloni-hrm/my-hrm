'use client'

import { useEffect, useState } from 'react'
import { TOAST_EVENT, type ToastDetail } from '@/lib/toast'

const DURATA_MS = 3200

/** Contenitore degli avvisi: uno alla volta, in basso al centro. */
export default function ToastHost() {
  const [corrente, setCorrente] = useState<ToastDetail | null>(null)

  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<ToastDetail>).detail
      if (detail?.message) setCorrente(detail)
    }

    window.addEventListener(TOAST_EVENT, onToast)
    return () => window.removeEventListener(TOAST_EVENT, onToast)
  }, [])

  useEffect(() => {
    if (!corrente) return
    const t = window.setTimeout(() => setCorrente(null), DURATA_MS)
    return () => window.clearTimeout(t)
  }, [corrente])

  return (
    <div className="ui-toast-host" aria-live="polite" role="status">
      {corrente && (
        <div
          key={corrente.id}
          className={`ui-toast ${corrente.tone === 'error' ? 'is-error' : ''}`}
        >
          {corrente.message}
        </div>
      )}
    </div>
  )
}
