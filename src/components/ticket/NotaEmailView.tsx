import { Mail } from 'lucide-react'
import AiIcon from '@/components/ui/AiIcon'
import { SEPARATORE_NOTE, senzaMarcatoreEmail } from '@/lib/storia-ticket'

/**
 * Icone di una nota presa dalle email: mail + AI. Il nome accessibile sta
 * in aria-label, così copiando il testo della nota non si copia anche
 * la descrizione delle icone.
 */
export function IconeNotaEmail() {
  return (
    <span
      role="img"
      aria-label="Nota dalle email, scritta dall’AI"
      title="Nota presa dalle email dall’AI"
      className="inline-flex shrink-0 select-none gap-0.5 text-[var(--ui-link)]"
    >
      <Mail size={14} aria-hidden />
      <AiIcon size={14} />
    </span>
  )
}

/**
 * Testo di una nota dalle email: il thread tra quadre come intestazione e
 * le singole note (comprese le risposte) in elenco.
 * `testo` è la voce senza la data, ad esempio "[Thread] nota 1 · nota 2".
 */
export default function NotaEmailView({ testo }: { testo: string }) {
  const pulito = senzaMarcatoreEmail(testo)
  const m = pulito.match(/^\[([^\]]*)\]\s*([\s\S]*)$/)
  const thread = m?.[1]?.trim() || null
  const corpo = (m ? m[2] : pulito).trim()
  const voci = corpo
    .split(SEPARATORE_NOTE)
    .map((v) => v.trim())
    .filter(Boolean)

  return (
    <div className="min-w-0">
      {thread && (
        <p className="m-0 mb-1 font-medium text-[var(--ui-display)]">[{thread}]</p>
      )}
      {voci.length > 1 ? (
        <ul className="m-0 list-disc space-y-1 pl-5 marker:text-[var(--ui-fg-2)]">
          {voci.map((v, i) => (
            <li key={i}>{v}</li>
          ))}
        </ul>
      ) : (
        <p className="m-0">{voci[0] ?? ''}</p>
      )}
    </div>
  )
}
