'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Eye, House, Maximize2 } from 'lucide-react'
import { RenderWidget, type VoceCatalogo } from '@/components/widget/catalogo'

/**
 * Card di un widget: icona, titolo, descrizione e tag. L'icona "occhio"
 * mostra l'anteprima del risultato al passaggio del mouse (o con il focus
 * da tastiera; un clic la tiene aperta, Esc la chiude).
 */

export default function WidgetCard({
  voce,
  inHome,
  pronto,
  onHome,
  onApri,
  azioni,
}: {
  voce: VoceCatalogo
  inHome: boolean
  pronto: boolean
  onHome: () => void
  onApri: () => void
  /** Azioni in più (per esempio "Aggiungi alla dashboard"). */
  azioni?: ReactNode
}) {
  const [anteprima, setAnteprima] = useState(false)
  const [fissata, setFissata] = useState(false)
  const chiudi = useRef<ReturnType<typeof setTimeout> | null>(null)
  const area = useRef<HTMLDivElement | null>(null)

  const apri = () => {
    if (chiudi.current) clearTimeout(chiudi.current)
    setAnteprima(true)
  }
  const chiudiPresto = () => {
    if (fissata) return
    if (chiudi.current) clearTimeout(chiudi.current)
    chiudi.current = setTimeout(() => setAnteprima(false), 180)
  }

  useEffect(() => {
    if (!anteprima) return
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAnteprima(false)
        setFissata(false)
      }
    }
    const fuori = (e: MouseEvent) => {
      if (fissata && area.current && !area.current.contains(e.target as Node)) {
        setAnteprima(false)
        setFissata(false)
      }
    }
    document.addEventListener('keydown', esc)
    document.addEventListener('mousedown', fuori)
    return () => {
      document.removeEventListener('keydown', esc)
      document.removeEventListener('mousedown', fuori)
    }
  }, [anteprima, fissata])

  useEffect(() => () => {
    if (chiudi.current) clearTimeout(chiudi.current)
  }, [])

  const { Icon } = voce
  const idAnteprima = `anteprima-${voce.id.replace(/[^a-z0-9-]/gi, '-')}`

  return (
    <article className="ui-card ui-wc" data-origine={voce.origine}>
      <div className="ui-wc-top">
        <span className="ui-wc-icon" aria-hidden="true">
          <Icon size={18} />
        </span>
        <div className="ui-wc-prev" ref={area} onMouseEnter={apri} onMouseLeave={chiudiPresto}>
          <button
            type="button"
            className="ui-kc-icon"
            aria-label={`Anteprima di ${voce.titolo}`}
            aria-expanded={anteprima}
            aria-controls={idAnteprima}
            onFocus={apri}
            onBlur={chiudiPresto}
            onClick={() => {
              setFissata((v) => !v)
              setAnteprima(true)
            }}
            title="Anteprima del risultato"
          >
            <Eye size={16} aria-hidden="true" />
          </button>
          {anteprima && (
            <div id={idAnteprima} className="ui-wc-pop" role="dialog" aria-label={`Anteprima: ${voce.titolo}`}>
              <p className="ui-wc-pop-t">{voce.titolo}</p>
              <div className="ui-wc-pop-body">
                <RenderWidget id={voce.id} compatto />
              </div>
            </div>
          )}
        </div>
      </div>

      <h3 className="ui-wc-title">{voce.titolo}</h3>
      <p className="ui-wc-desc">{voce.descrizione}</p>

      {voce.tag.length > 0 && (
        <ul className="ui-wc-tags" aria-label="Tag">
          {voce.tag.map((t) => (
            <li key={t} className="ui-chip ui-chip-sm">
              {t}
            </li>
          ))}
        </ul>
      )}

      <div className="ui-wc-foot">
        <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={onApri}>
          <Maximize2 size={14} aria-hidden="true" />
          Apri
        </button>
        <button
          type="button"
          className={`ui-btn ui-btn-sm ${inHome ? 'ui-btn-ink' : 'ui-btn-ghost'}`}
          aria-pressed={inHome}
          disabled={!pronto}
          onClick={onHome}
          title={inHome ? 'Togli dalla Home' : 'Mostra anche in Home'}
        >
          <House size={14} aria-hidden="true" />
          {inHome ? 'In Home' : 'Metti in Home'}
        </button>
        {azioni}
      </div>
    </article>
  )
}
