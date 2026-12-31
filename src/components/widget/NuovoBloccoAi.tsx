'use client'

import { useMemo, useState } from 'react'
import { Copy, Download, Sparkles } from 'lucide-react'
import Drawer from '@/components/ui/Drawer'
import { toast } from '@/lib/toast'
import { MAX_BYTE_BLOCCO, MESSAGGIO_ALTEZZA, NOME_BLOCCO, ORE_PRIMA_DI_AVVISARE, type InfoBlocco } from '@/lib/blocchi'

/**
 * "Aggiungi widget dall'AI": compili cosa deve mostrare il widget e ottieni
 * il prompt completo da dare all'altra AI (regole del blocco, caricamento,
 * altezza) più l'elenco di quello che le serve. MyHRM non salva nulla qui:
 * il widget compare in /widget quando l'AI carica il blocco.
 */

const FREQUENZE = ['ogni ora', 'ogni 15 minuti', 'ogni giorno alle 8:00', 'una volta, a mano'] as const

const slug = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)

type Dati = {
  titolo: string
  nome: string
  descrizione: string
  contenuto: string
  fonti: string
  frequenza: string
  compatto: string
}

function creaPrompt(d: Dati, origine: string) {
  const url = `${origine}/api/blocchi/${d.nome}`
  const titoloCod = encodeURIComponent(d.titolo)
  const descrCod = encodeURIComponent(d.descrizione || '')
  return `Devi creare un blocco (widget) per MyHRM, il gestionale ticket del team HRM, e caricarlo ${d.frequenza}.

## Cosa deve mostrare
Titolo: ${d.titolo}
${d.descrizione ? `Descrizione breve: ${d.descrizione}\n` : ''}Contenuto:
${d.contenuto || '(da definire)'}

${d.fonti ? `Dati da usare: ${d.fonti}\n\n` : ''}In Home (versione compatta): ${d.compatto || 'mostra solo l\'essenziale: pochi numeri o poche righe, niente filtri'}.

## Regole del blocco
- Un file HTML completo che inizia con <!DOCTYPE html>, con dati, stile e script dentro il file. Niente librerie esterne se non indispensabili. Massimo ${Math.round(MAX_BYTE_BLOCCO / 1_000_000)} MB (meglio sotto 300 KB).
- NON scrivere il titolo nel blocco: lo mostra MyHRM sopra il riquadro.
- Sfondo trasparente, nessun bordo o ombra esterna: la card la disegna MyHRM.
- Il blocco gira in un iframe isolato (sandbox): gli script funzionano, i link devono avere target="_blank", localStorage e cookie NON sono disponibili (se li usi, in try/catch).
- Leggi i parametri con new URLSearchParams(location.search):
  - tema = "chiaro" oppure "scuro": colori leggibili in entrambi. Palette del prototipo MyHRM: cobalto, avorio, miele; verde/miele/rosso per ok/avviso/errore. Etichette e numeri piccoli in carattere monospaziato.
  - compatto = "1" quando il blocco è in Home: mostra la versione ridotta descritta sopra.
- Deve funzionare da 320 px (telefono) a 1200 px di larghezza.
- Se i dati non ci sono o sono parziali, dillo chiaramente nel blocco: non inventare valori.
- In fondo al <body> metti questo script, che comunica l'altezza a MyHRM:
<script>
  (function () {
    var invia = function () {
      parent.postMessage({ tipo: '${MESSAGGIO_ALTEZZA}', altezza: document.documentElement.scrollHeight }, '*')
    }
    new ResizeObserver(invia).observe(document.documentElement)
    window.addEventListener('load', invia)
    invia()
  })()
</script>

## Come caricarlo (${d.frequenza})
La chiave di MyHRM è salvata come segreto di rete nell'ambiente cloud "MyHRM blocchi" per il dominio ${origine.replace(/^https?:\/\//, '')}: l'ambiente aggiunge da solo l'intestazione Authorization alle richieste verso MyHRM. Tu NON devi conoscerla né scriverla (se ti serve una chiave, fermati e chiedimelo: non chiederla in chat). L'attività pianificata deve girare in quell'ambiente.

PUT ${url}
Intestazioni:
  X-Titolo: ${titoloCod}
${d.descrizione ? `  X-Descrizione: ${descrCod}\n` : ''}  Content-Type: text/html; charset=utf-8
Corpo: il file HTML.

Esempio con curl:
curl -X PUT "${url}" \\
  -H "X-Titolo: ${titoloCod}" \\
${d.descrizione ? `  -H "X-Descrizione: ${descrCod}" \\\n` : ''}  -H "Content-Type: text/html; charset=utf-8" \\
  --data-binary @${d.nome}.html

Risposte: {"ok":true,...} = caricato; 401 = chiave mancante o sbagliata (l'attività non gira nell'ambiente "MyHRM blocchi" o il segreto di rete non è impostato); 400 = nome o file non validi (deve iniziare con <!DOCTYPE html>); 413 = file troppo grande.
Usa sempre il nome "${d.nome}": ricaricare con lo stesso nome sostituisce il blocco. Se non viene aggiornato da più di ${ORE_PRIMA_DI_AVVISARE} ore, MyHRM lo segnala in rosso.

Quando hai finito, mostrami un'anteprima del blocco in tema chiaro e scuro, normale e compatto.`
}

export default function NuovoBloccoAi({ esistenti }: { esistenti: InfoBlocco[] }) {
  const [aperto, setAperto] = useState(false)
  const [dati, setDati] = useState<Dati>({
    titolo: '',
    nome: '',
    descrizione: '',
    contenuto: '',
    fonti: '',
    frequenza: FREQUENZE[0],
    compatto: '',
  })
  const [nomeToccato, setNomeToccato] = useState(false)

  const nomeValido = NOME_BLOCCO.test(dati.nome)
  const giaUsato = esistenti.find((b) => b.nome === dati.nome)
  const pronto = dati.titolo.trim().length > 0 && nomeValido && dati.contenuto.trim().length > 0

  const prompt = useMemo(
    () => (pronto ? creaPrompt({ ...dati, titolo: dati.titolo.trim() }, typeof window !== 'undefined' ? window.location.origin : '') : ''),
    [dati, pronto]
  )

  const copia = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
      toast('Prompt copiato: incollalo all\'altra AI.')
    } catch {
      toast('Copia non riuscita.', 'error')
    }
  }

  const scarica = () => {
    const blob = new Blob([prompt], { type: 'text/markdown;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `prompt-blocco-${dati.nome}.md`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const set = (patch: Partial<Dati>) => setDati((d) => ({ ...d, ...patch }))

  return (
    <>
      <button type="button" className="ui-btn ui-btn-sm ui-btn-primary" onClick={() => setAperto(true)}>
        <Sparkles size={14} aria-hidden="true" />
        Aggiungi widget dall&apos;AI
      </button>

      <Drawer open={aperto} onClose={() => setAperto(false)} eyebrow="Blocchi dall'AI" title="Nuovo widget dall'AI" width={680}>
        <p className="m-0 text-sm text-[var(--ui-fg-2)]">
          Descrivi il widget: MyHRM prepara il prompt completo da dare all&apos;altra AI. Il widget comparirà qui da solo al primo
          caricamento.
        </p>

        <form className="ui-jm-form" onSubmit={(e) => e.preventDefault()}>
          <label>
            Titolo
            <input
              className="ui-input"
              value={dati.titolo}
              maxLength={80}
              autoFocus
              placeholder="Esito di dbt_bronze_to_gold"
              onChange={(e) => set({ titolo: e.target.value, ...(nomeToccato ? {} : { nome: slug(e.target.value) }) })}
            />
          </label>
          <label>
            Nome del blocco
            <input
              className="ui-input font-mono"
              value={dati.nome}
              maxLength={60}
              aria-invalid={dati.nome !== '' && !nomeValido}
              onChange={(e) => {
                setNomeToccato(true)
                set({ nome: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })
              }}
            />
          </label>
          {giaUsato && (
            <p className="ui-jm-wide m-0 text-[12px] text-[var(--ui-meta-honey)]">
              Esiste già il blocco &quot;{giaUsato.titolo}&quot; con questo nome: caricandolo verrà sostituito.
            </p>
          )}
          <label className="ui-jm-wide">
            Descrizione breve (facoltativa)
            <input
              className="ui-input"
              value={dati.descrizione}
              maxLength={300}
              placeholder="Esito giornaliero in produzione, ultimi 14 giorni"
              onChange={(e) => set({ descrizione: e.target.value })}
            />
          </label>
          <label className="ui-jm-wide">
            Cosa deve mostrare
            <textarea
              className="ui-input"
              rows={4}
              value={dati.contenuto}
              placeholder="Un cerchio per ciascuno degli ultimi 14 giorni: verde se il run è riuscito, rosso se è fallito… Cliccando un giorno, il dettaglio sotto."
              onChange={(e) => set({ contenuto: e.target.value })}
            />
          </label>
          <label className="ui-jm-wide">
            Da dove prendere i dati (facoltativo)
            <input
              className="ui-input"
              value={dati.fonti}
              placeholder="Email in Outlook nella cartella AM Manutenzione › Databricks Jobs"
              onChange={(e) => set({ fonti: e.target.value })}
            />
          </label>
          <label>
            Aggiornamento
            <select className="ui-input" value={dati.frequenza} onChange={(e) => set({ frequenza: e.target.value })}>
              {FREQUENZE.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          <label>
            In Home mostra (facoltativo)
            <input
              className="ui-input"
              value={dati.compatto}
              placeholder="Solo i cerchi, senza dettaglio"
              onChange={(e) => set({ compatto: e.target.value })}
            />
          </label>
        </form>

        <section className="ui-jm-conn" aria-label="Cosa serve all'altra AI">
          <h3 className="ui-label m-0">Cosa serve all&apos;altra AI</h3>
          <ul className="m-0 flex flex-col gap-1 pl-5 text-[13px]">
            <li>Il prompt qui sotto.</li>
            <li>
              L&apos;ambiente cloud <b>MyHRM blocchi</b> (Impostazioni › Code): dominio <code>my-hrm-tau.vercel.app</code> tra i
              consentiti e la chiave <code>BLOCCHI_UPLOAD_KEY</code> come <b>segreto di rete</b> (<code>Authorization: Bearer …</code>).
              Mai la chiave in chat o nel prompt.
            </li>
            <li>
              Un&apos;attività pianificata {dati.frequenza} che gira in quell&apos;ambiente, con accesso ai dati da usare (per
              esempio Outlook).
            </li>
          </ul>
        </section>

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
          <p className="ui-empty !p-5">Compila titolo, nome e cosa deve mostrare: il prompt compare qui.</p>
        )}
      </Drawer>
    </>
  )
}
