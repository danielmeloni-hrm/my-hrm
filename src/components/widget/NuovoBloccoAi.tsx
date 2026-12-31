'use client'

import { useMemo, useState } from 'react'
import { Copy, Download, Plus, Sparkles, Trash2 } from 'lucide-react'
import Drawer from '@/components/ui/Drawer'
import { toast } from '@/lib/toast'
import {
  MAX_BYTE_BLOCCO,
  MESSAGGIO_ALTEZZA,
  NOME_BLOCCO,
  ORE_PRIMA_DI_AVVISARE,
  leggiTag,
  type InfoBlocco,
} from '@/lib/blocchi'

/**
 * "Aggiungi widget dall'AI": si descrive una fonte di dati e uno o più
 * widget (blocchi) che ne derivano. MyHRM prepara il prompt per
 * un'attività pianificata di Claude e i passi per crearla. Qui non si salva
 * nulla: i widget compaiono nel catalogo al primo caricamento.
 */

const FREQUENZE = ['ogni ora', 'ogni 15 minuti', 'ogni giorno alle 8:00', 'una volta, a mano'] as const
const AMBIENTE = 'MyHRM blocchi'

const slug = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)

type Blocco = {
  id: string
  titolo: string
  nome: string
  nomeToccato: boolean
  descrizione: string
  tag: string
  contenuto: string
  compatto: string
}

const bloccoVuoto = (): Blocco => ({
  id: Math.random().toString(36).slice(2),
  titolo: '',
  nome: '',
  nomeToccato: false,
  descrizione: '',
  tag: '',
  contenuto: '',
  compatto: '',
})

const codifica = (s: string) => encodeURIComponent(s)

function creaPrompt(fonte: string, connettori: string, frequenza: string, blocchi: Blocco[], origine: string) {
  const host = origine.replace(/^https?:\/\//, '')
  const sezioni = blocchi
    .map((b, i) => {
      const tag = leggiTag(b.tag)
      return `### Blocco ${i + 1}: ${b.titolo}
- Nome (fisso, non cambiarlo): ${b.nome}
- Intestazioni del caricamento: X-Titolo: ${codifica(b.titolo)}${b.descrizione ? ` · X-Descrizione: ${codifica(b.descrizione)}` : ''}${tag.length ? ` · X-Tag: ${codifica(tag.join(', '))}` : ''}
- Cosa mostra:
${b.contenuto.trim()}
- In Home (compatto=1): ${b.compatto.trim() || 'solo l\'essenziale: pochi numeri o poche righe, niente filtri'}`
    })
    .join('\n\n')

  return `Sei un'attività pianificata che aggiorna ${blocchi.length === 1 ? 'un widget' : `${blocchi.length} widget`} di MyHRM, il gestionale ticket del team HRM. Giri ${frequenza}, da sola: non chiedere conferme e non aspettare risposte.

## Dati
${fonte.trim() || '(fonte da indicare)'}
${connettori.trim() ? `Connettori da usare: ${connettori.trim()}.\n` : ''}Leggi i dati UNA volta e usali per tutti i blocchi qui sotto. Non inventare valori: se mancano o sono parziali, scrivilo chiaramente nel blocco.

## Blocchi da produrre
${sezioni}

## Regole di ogni blocco
- Un file HTML completo che inizia con <!DOCTYPE html>, con dati, stile e script dentro il file. Niente librerie esterne se non indispensabili. Massimo ${Math.round(MAX_BYTE_BLOCCO / 1_000_000)} MB (meglio sotto 300 KB).
- NON scrivere il titolo nel blocco: lo mostra MyHRM. Sfondo trasparente, nessun bordo o ombra esterna.
- Gira in un iframe isolato: gli script funzionano, i link devono avere target="_blank", localStorage e cookie NON ci sono (se li usi, in try/catch).
- Parametri da new URLSearchParams(location.search): tema = "chiaro" | "scuro" (colori leggibili in entrambi; palette del prototipo MyHRM: cobalto, avorio, miele; verde/miele/rosso per ok/avviso/errore; etichette e numeri piccoli in monospaziato) e compatto = "1" in Home.
- Deve funzionare da 320 px a 1200 px di larghezza.
- In fondo al <body>, questo script comunica l'altezza a MyHRM:
<script>
  (function () {
    var invia = function () { parent.postMessage({ tipo: '${MESSAGGIO_ALTEZZA}', altezza: document.documentElement.scrollHeight }, '*') }
    new ResizeObserver(invia).observe(document.documentElement)
    window.addEventListener('load', invia)
    invia()
  })()
</script>

## Caricamento
Per ogni blocco: PUT ${origine}/api/blocchi/<nome> con le intestazioni indicate nella sua sezione, più Content-Type: text/html; charset=utf-8, e il file HTML come corpo. Per esempio:
curl -sS -X PUT "${origine}/api/blocchi/${blocchi[0]?.nome ?? '<nome>'}" -H "X-Titolo: ${codifica(blocchi[0]?.titolo ?? '')}" -H "Content-Type: text/html; charset=utf-8" --data-binary @${blocchi[0]?.nome ?? 'blocco'}.html
La chiave di MyHRM NON la conosci e NON devi scriverla: è un segreto di rete dell'ambiente cloud "${AMBIENTE}" e viene aggiunta da sola alle richieste verso ${host}. Non chiederla e non cercarla.
Risposte: {"ok":true,...} caricato; 401 chiave mancante (l'attività non gira nell'ambiente "${AMBIENTE}"); 400 nome, titolo o file non validi; 413 file troppo grande.
Se un blocco fallisce, carica comunque gli altri. Se non viene aggiornato da più di ${ORE_PRIMA_DI_AVVISARE} ore, MyHRM lo segnala in rosso.

## Alla fine
Scrivi solo una riga per blocco: nome e risposta di MyHRM (ok o codice d'errore). Non modificare repository o altri file.`
}

export default function NuovoBloccoAi({ esistenti }: { esistenti: InfoBlocco[] }) {
  const [aperto, setAperto] = useState(false)
  const [fonte, setFonte] = useState('')
  const [connettori, setConnettori] = useState('')
  const [frequenza, setFrequenza] = useState<string>(FREQUENZE[0])
  const [blocchi, setBlocchi] = useState<Blocco[]>([bloccoVuoto()])

  const cambia = (id: string, patch: Partial<Blocco>) => setBlocchi((bb) => bb.map((b) => (b.id === id ? { ...b, ...patch } : b)))

  const nomiDoppi = useMemo(() => {
    const visti = new Map<string, number>()
    for (const b of blocchi) visti.set(b.nome, (visti.get(b.nome) ?? 0) + 1)
    return new Set([...visti].filter(([n, c]) => n && c > 1).map(([n]) => n))
  }, [blocchi])

  const pronto =
    fonte.trim().length > 0 &&
    blocchi.length > 0 &&
    nomiDoppi.size === 0 &&
    blocchi.every((b) => b.titolo.trim() && NOME_BLOCCO.test(b.nome) && b.contenuto.trim())

  const prompt = useMemo(
    () => (pronto ? creaPrompt(fonte, connettori, frequenza, blocchi, typeof window !== 'undefined' ? window.location.origin : '') : ''),
    [pronto, fonte, connettori, frequenza, blocchi]
  )

  const copia = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
      toast('Prompt copiato: incollalo nelle istruzioni dell\'attività pianificata.')
    } catch {
      toast('Copia non riuscita.', 'error')
    }
  }

  const scarica = () => {
    const blob = new Blob([prompt], { type: 'text/markdown;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `prompt-widget-${blocchi[0]?.nome || 'ai'}.md`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <>
      <button type="button" className="ui-btn ui-btn-sm ui-btn-primary" onClick={() => setAperto(true)}>
        <Sparkles size={14} aria-hidden="true" />
        Aggiungi widget dall&apos;AI
      </button>

      <Drawer open={aperto} onClose={() => setAperto(false)} eyebrow="Widget dall'AI" title="Nuovi widget dall'AI" width={720}>
        <ol className="ui-nb-passi">
          <li>
            <b>Descrivi qui</b> la fonte dei dati e i widget che ne vuoi ricavare (uno o più: un&apos;attività sola li aggiorna
            tutti, leggendo i dati una volta).
          </li>
          <li>
            <b>Copia il prompt</b> e su claude.ai crea una <b>nuova attività pianificata</b> {frequenza}: incollalo nelle
            istruzioni.
          </li>
          <li>
            In <b>Ambiente cloud</b> scegli <b>{AMBIENTE}</b> (Impostazioni › Code: dominio di MyHRM consentito e chiave come
            segreto di rete). Se il campo non compare, scegli prima un repository.
          </li>
          <li>
            In <b>Impostazioni avanzate › Connettori</b> attiva quelli dei dati (per le email: Microsoft 365).
          </li>
          <li>
            <b>Crea</b> e falla partire una volta a mano: i widget compaiono qui nel catalogo, pronti per Home e dashboard.
          </li>
        </ol>

        <form className="ui-jm-form" onSubmit={(e) => e.preventDefault()}>
          <h3 className="ui-label m-0">Dati</h3>
          <label className="ui-jm-wide">
            Da dove prendere i dati
            <textarea
              className="ui-input"
              rows={2}
              value={fonte}
              autoFocus
              placeholder="Email in Outlook, cartelle AM Manutenzione › Databricks Jobs e AM Manutenzione, ultimi 90 giorni"
              onChange={(e) => setFonte(e.target.value)}
            />
          </label>
          <label>
            Connettori
            <input className="ui-input" value={connettori} placeholder="Microsoft 365" onChange={(e) => setConnettori(e.target.value)} />
          </label>
          <label>
            Aggiornamento
            <select className="ui-input" value={frequenza} onChange={(e) => setFrequenza(e.target.value)}>
              {FREQUENZE.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
        </form>

        {blocchi.map((b, i) => {
          const giaUsato = esistenti.find((x) => x.nome === b.nome)
          return (
            <form key={b.id} className="ui-jm-form" onSubmit={(e) => e.preventDefault()} aria-label={`Widget ${i + 1}`}>
              <div className="ui-jm-wide flex items-center gap-2">
                <h3 className="ui-label m-0 flex-1">Widget {i + 1}</h3>
                {blocchi.length > 1 && (
                  <button
                    type="button"
                    className="ui-kc-icon ui-kc-icon-danger"
                    onClick={() => setBlocchi((bb) => bb.filter((x) => x.id !== b.id))}
                    aria-label={`Togli il widget ${i + 1}`}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
              <label>
                Titolo
                <input
                  className="ui-input"
                  value={b.titolo}
                  maxLength={80}
                  placeholder="dbt_bronze_to_gold"
                  onChange={(e) => cambia(b.id, { titolo: e.target.value, ...(b.nomeToccato ? {} : { nome: slug(e.target.value) }) })}
                />
              </label>
              <label>
                Nome del blocco
                <input
                  className="ui-input font-mono"
                  value={b.nome}
                  maxLength={60}
                  aria-invalid={(b.nome !== '' && !NOME_BLOCCO.test(b.nome)) || nomiDoppi.has(b.nome)}
                  onChange={(e) => cambia(b.id, { nomeToccato: true, nome: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })}
                />
              </label>
              {nomiDoppi.has(b.nome) && <p className="ui-jm-wide m-0 text-[12px] text-[var(--st-danger)]">Due widget hanno lo stesso nome.</p>}
              {giaUsato && (
                <p className="ui-jm-wide m-0 text-[12px] text-[var(--ui-meta-honey)]">
                  Esiste già il blocco &quot;{giaUsato.titolo}&quot;: verrà sostituito.
                </p>
              )}
              <label>
                Descrizione breve
                <input className="ui-input" value={b.descrizione} maxLength={300} onChange={(e) => cambia(b.id, { descrizione: e.target.value })} />
              </label>
              <label>
                Tag (separati da virgola)
                <input className="ui-input" value={b.tag} placeholder="Esselunga, Job, Databricks" onChange={(e) => cambia(b.id, { tag: e.target.value })} />
              </label>
              <label className="ui-jm-wide">
                Cosa deve mostrare
                <textarea
                  className="ui-input"
                  rows={3}
                  value={b.contenuto}
                  placeholder="Un cerchio per ciascuno degli ultimi 14 giorni: verde riuscito, rosso fallito… Cliccando un giorno, il dettaglio sotto."
                  onChange={(e) => cambia(b.id, { contenuto: e.target.value })}
                />
              </label>
              <label className="ui-jm-wide">
                In Home mostra (facoltativo)
                <input className="ui-input" value={b.compatto} placeholder="Solo i cerchi, senza dettaglio" onChange={(e) => cambia(b.id, { compatto: e.target.value })} />
              </label>
            </form>
          )
        })}

        <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost self-start" onClick={() => setBlocchi((bb) => [...bb, bloccoVuoto()])}>
          <Plus size={14} aria-hidden="true" />
          Altro widget dagli stessi dati
        </button>

        {pronto ? (
          <>
            <pre className="ui-jm-code !max-h-[340px] whitespace-pre-wrap">{prompt}</pre>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="ui-btn ui-btn-sm ui-btn-primary" onClick={() => void copia()}>
                <Copy size={14} aria-hidden="true" />
                Copia prompt
              </button>
              <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={scarica}>
                <Download size={14} aria-hidden="true" />
                Scarica .md
              </button>
            </div>
          </>
        ) : (
          <p className="ui-empty !p-5">Compila la fonte dei dati e, per ogni widget, titolo, nome e cosa mostrare: il prompt compare qui.</p>
        )}
      </Drawer>
    </>
  )
}
