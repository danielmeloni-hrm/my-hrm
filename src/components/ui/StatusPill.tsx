/**
 * Pillole di stato, priorità e ambiente.
 * Sempre pallino + parola, mai solo colore. Pallino pieno per gli stati
 * attivi, cerchio vuoto per stand-by, da pingare e da pianificare.
 * L'ambra serve solo per pallini e bordi, mai per il testo.
 */

export type StatusTone = 'work' | 'warn' | 'ok' | 'danger' | 'idle'

type ToneInfo = { tone: StatusTone; hollow: boolean }

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()

/** Stati di ticket, incident, change e collaudo nella loro scala visiva. */
export function statusTone(stato: string | null | undefined): ToneInfo {
  const s = norm(stato ?? '')

  if (!s) return { tone: 'idle', hollow: true }
  if (s.includes('stand-by') || s.includes('standby') || s.includes('sospes'))
    return { tone: 'idle', hollow: true }
  if (s.includes('da pingare') || s.includes('da pianificare') || s.includes('non iniziat') || s.includes('da iniziare'))
    return { tone: s.includes('pingare') ? 'warn' : 'idle', hollow: true }
  if (s.includes('cancellat') || s.includes('fallit') || s.includes('bloccat') || s.includes('errore') || s.includes('rifiutat'))
    return { tone: 'danger', hollow: false }
  if (s.includes('attesa di chiusura')) return { tone: 'ok', hollow: true }
  if (s.includes('complet') || s.includes('chius') || s.includes('superat') || s.includes('risolt') || s.includes('rilasciat'))
    return { tone: 'ok', hollow: false }
  if (s.includes('attenzione') || s.includes('in test') || s.includes('collaudo'))
    return { tone: 'warn', hollow: false }
  if (s.includes('attesa')) return { tone: 'idle', hollow: false }
  if (s.includes('lavorazione') || s.includes('in corso') || s.includes('pianificat') || s.includes('aperto') || s.includes('nuovo'))
    return { tone: 'work', hollow: false }

  return { tone: 'idle', hollow: false }
}

export function StatusDot({
  stato,
  tone,
  hollow,
}: {
  stato?: string | null
  tone?: StatusTone
  hollow?: boolean
}) {
  const info = tone ? { tone, hollow: !!hollow } : statusTone(stato)
  return (
    <span
      className={`ui-dot ${info.hollow ? 'is-hollow' : ''}`}
      data-tone={info.tone}
      aria-hidden="true"
    />
  )
}

export default function StatusPill({
  stato,
  className = '',
}: {
  stato: string | null | undefined
  className?: string
}) {
  const testo = stato?.trim() || 'Senza stato'
  return (
    <span className={`ui-status ${className}`}>
      <StatusDot stato={stato} />
      {testo}
    </span>
  )
}

const PRIO_LIVELLO: Record<string, number> = {
  bassa: 1,
  media: 2,
  alta: 3,
  urgente: 3,
}

/** Priorità: 3 barrette e parola. */
export function PriorityTag({ priorita }: { priorita: string | null | undefined }) {
  const parola = priorita?.trim() || 'Non indicata'
  const n = PRIO_LIVELLO[norm(parola)] ?? 0

  return (
    <span className="ui-prio">
      <span className="ui-bars" aria-hidden="true">
        <span className={n >= 1 ? 'on' : ''} />
        <span className={n >= 2 ? 'on' : ''} />
        <span className={n >= 3 ? 'on' : ''} />
      </span>
      {parola}
    </span>
  )
}

/** Ambiente di rilascio: Produzione (ambra) o Test (cobalto). */
export function EnvPill({ ambiente }: { ambiente: string | null | undefined }) {
  const prod = /prod/i.test(ambiente ?? '')
  return (
    <span className="ui-env">
      <StatusDot tone={prod ? 'warn' : 'work'} />
      {prod ? 'Produzione' : ambiente?.trim() || 'Test'}
    </span>
  )
}
