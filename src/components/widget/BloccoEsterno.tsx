'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { MESSAGGIO_ALTEZZA, ORE_PRIMA_DI_AVVISARE, SANDBOX_BLOCCO, oreDa, type InfoBlocco } from '@/lib/blocchi'

/**
 * Un blocco HTML generato da un'altra AI, mostrato in un riquadro isolato
 * (non vede la sessione di MyHRM). Ogni 5 minuti controlla solo la data
 * di aggiornamento: l'HTML si ricarica quando ne arriva una versione nuova.
 * Il blocco può comunicare la sua altezza (docs/blocchi-ai.md).
 */

const OGNI_MS = 5 * 60_000
const ALTEZZA_MIN = 80
const ALTEZZA_MAX = 2400

function temaAttuale(): 'chiaro' | 'scuro' {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('dark') ? 'scuro' : 'chiaro'
}

/** "Aggiornato 31/12, 11:52" (rosso se più vecchio di 2 ore), per l'angolo in alto a destra di una card. */
export function AggiornamentoBlocco({ iso }: { iso: string }) {
  const [adesso, setAdesso] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setAdesso(Date.now()), 60_000)
    return () => clearInterval(t)
  }, [])
  const ore = oreDa(iso, adesso)
  const vecchio = ore > ORE_PRIMA_DI_AVVISARE
  const quando = new Date(iso).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  return (
    <span
      className="ui-bl-meta"
      data-vecchio={vecchio || undefined}
      title={vecchio ? `Non aggiornato da ${Math.floor(ore)} ore` : `Aggiornato il ${quando}`}
    >
      {vecchio ? `Fermo da ${Math.floor(ore)} h · ` : 'Agg. '}
      {quando}
    </span>
  )
}

export default function BloccoEsterno({
  nome,
  compatto = false,
  onInfo,
  mostraAggiornamento = true,
}: {
  nome: string
  compatto?: boolean
  /** Per chi mostra il titolo: riceve titolo e data quando arrivano. */
  onInfo?: (info: InfoBlocco | null) => void
  /** false quando l'ora di aggiornamento la mostra già l'intestazione della card. */
  mostraAggiornamento?: boolean
}) {
  const [info, setInfo] = useState<InfoBlocco | null>(null)
  const [stato, setStato] = useState<'carico' | 'ok' | 'assente' | 'errore'>('carico')
  const [messaggio, setMessaggio] = useState<string | null>(null)
  const [altezza, setAltezza] = useState<number | null>(null)
  const [tema, setTema] = useState<'chiaro' | 'scuro'>('chiaro')
  const frame = useRef<HTMLIFrameElement | null>(null)
  const onInfoRef = useRef(onInfo)
  onInfoRef.current = onInfo

  const controlla = useCallback(async () => {
    try {
      const res = await fetch(`/api/blocchi/${nome}?info=1`, { cache: 'no-store' })
      if (res.status === 401 || res.status === 403) {
        setStato('errore')
        setMessaggio(res.status === 401 ? 'Sessione scaduta: rientra in MyHRM.' : 'Visibile solo agli account HRM.')
        return
      }
      const json = (await res.json().catch(() => null)) as { ok?: boolean; caricato?: boolean; blocco?: InfoBlocco | null } | null
      if (!res.ok || !json?.ok) {
        setStato('errore')
        setMessaggio(`Errore ${res.status}`)
        return
      }
      if (!json.caricato || !json.blocco) {
        setStato('assente')
        setInfo(null)
        onInfoRef.current?.(null)
        return
      }
      const nuovo = json.blocco
      setInfo((prima) => (prima?.aggiornato_il === nuovo.aggiornato_il ? prima : nuovo))
      onInfoRef.current?.(nuovo)
      setStato('ok')
    } catch {
      setStato('errore')
      setMessaggio('Impossibile raggiungere il server.')
    }
  }, [nome])

  useEffect(() => {
    setTema(temaAttuale())
    void controlla()
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void controlla()
    }, OGNI_MS)
    // Il tema del sito cambia: il blocco si ricarica con quello nuovo.
    const osserva = new MutationObserver(() => setTema(temaAttuale()))
    osserva.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => {
      clearInterval(t)
      osserva.disconnect()
    }
  }, [controlla])

  // Altezza comunicata dal blocco: si accetta solo dal proprio riquadro.
  useEffect(() => {
    const ricevi = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return
      const d = e.data as { tipo?: unknown; altezza?: unknown } | null
      if (!d || d.tipo !== MESSAGGIO_ALTEZZA || typeof d.altezza !== 'number' || !Number.isFinite(d.altezza)) return
      setAltezza(Math.min(ALTEZZA_MAX, Math.max(ALTEZZA_MIN, Math.ceil(d.altezza))))
    }
    window.addEventListener('message', ricevi)
    return () => window.removeEventListener('message', ricevi)
  }, [])

  if (stato === 'carico') return <p className="ui-meta m-0 p-4 text-[var(--ui-fg-2)]">Caricamento…</p>
  if (stato === 'errore') return <p className="ui-banner m-0">{messaggio}</p>
  if (stato === 'assente' || !info) {
    return (
      <div className="ui-empty !p-5">
        Il blocco <code>{nome}</code> non è ancora stato caricato dall&apos;AI.
      </div>
    )
  }

  const src = `/api/blocchi/${nome}?v=${encodeURIComponent(info.aggiornato_il)}&tema=${tema}${compatto ? '&compatto=1' : ''}`

  return (
    <div className="ui-bl">
      {mostraAggiornamento && (
        <div className="ui-bl-top">
          <AggiornamentoBlocco iso={info.aggiornato_il} />
        </div>
      )}
      <iframe
        ref={frame}
        key={src}
        src={src}
        title={info.titolo}
        sandbox={SANDBOX_BLOCCO}
        referrerPolicy="no-referrer"
        loading="lazy"
        className="ui-bl-frame"
        style={{ height: altezza ?? (compatto ? 220 : 360) }}
      />
    </div>
  )
}
