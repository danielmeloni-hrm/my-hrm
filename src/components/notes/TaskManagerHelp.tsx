"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CircleHelp, ListChecks, X } from "lucide-react";
import { STATO_TICKET_LIST } from "@/components/parametri_ticket/attivita";
import { toast } from "@/lib/toast";

/**
 * Aiuti del Task Manager (note di tipo "taskmanager"), in due pulsanti:
 * - "Regole": come si scrive una riga;
 * - "Stati": gli stati ammessi tra parentesi (clic per copiarli).
 * Si aprono passando sopra il pulsante, con il focus da tastiera o con un
 * clic; si chiudono con Esc o cliccando fuori. Le regole sono quelle lette
 * da src/lib/task-manager.ts.
 */
export default function TaskManagerHelp() {
  return (
    <>
      <Popover etichetta="Regole" titolo="Come compilare il Task Manager" icona="regole">
        <ContenutoRegole />
      </Popover>
      <Popover etichetta="Stati" titolo="Stati ammessi" icona="stati">
        <ContenutoStati />
      </Popover>
    </>
  );
}

function Popover({
  etichetta,
  titolo,
  icona,
  children,
}: {
  etichetta: string;
  titolo: string;
  icona: "regole" | "stati";
  children: React.ReactNode;
}) {
  const [aperto, setAperto] = useState(false);
  const [fissato, setFissato] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const id = useId();

  useEffect(() => {
    if (!aperto) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAperto(false);
        setFissato(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setAperto(false);
        setFissato(false);
      }
    };

    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [aperto]);

  return (
    <div
      ref={boxRef}
      className="relative shrink-0"
      onMouseEnter={() => setAperto(true)}
      onMouseLeave={() => {
        if (!fissato) setAperto(false);
      }}
    >
      <button
        type="button"
        className="ui-tm-help-btn"
        aria-label={`${titolo}`}
        aria-expanded={aperto}
        aria-controls={id}
        onClick={() => {
          // Primo clic: resta aperto anche togliendo il mouse. Secondo: chiude.
          if (fissato) {
            setFissato(false);
            setAperto(false);
          } else {
            setFissato(true);
            setAperto(true);
          }
        }}
        onFocus={() => setAperto(true)}
      >
        {icona === "regole" ? (
          <CircleHelp size={16} aria-hidden="true" />
        ) : (
          <ListChecks size={16} aria-hidden="true" />
        )}
        <span>{etichetta}</span>
      </button>

      {aperto && (
        <div id={id} role="dialog" aria-label={titolo} className="ui-tm-help">
          <div className="ui-tm-help-head">
            <strong>{titolo}</strong>
            <button
              type="button"
              className="ui-tm-help-close"
              aria-label="Chiudi"
              onClick={() => {
                setAperto(false);
                setFissato(false);
              }}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          {children}
        </div>
      )}
    </div>
  );
}

function ContenutoRegole() {
  return (
    <>
      <ol>
        <li>
          Ogni ticket comincia con un <b>trattino</b> a inizio riga, seguito dal
          cliente: <code>- @APPECOM</code>. Se il nome ha spazi usa le virgolette:{" "}
          <code>- @&quot;Banca Sella&quot;</code>.
        </li>
        <li>
          Indica il ticket con il <b>TAG</b> <code>#ESSPRJ4</code> oppure, se non lo
          hai, con il <b>titolo</b> tra virgolette <code>&quot;Report mensile&quot;</code>.
          Se ci sono entrambi vale il TAG. Un TAG deve contenere almeno una lettera:{" "}
          <code>#2</code> resta testo.
        </li>
        <li>
          <b>Stato</b> tra parentesi, facoltativo: <code>(In lavorazione)</code>.
          L&apos;elenco completo è nel pulsante <b>Stati</b>. Se lo stato manca,
          il ticket lo mantiene.
        </li>
        <li>
          <b>Avanzamento</b>: <code>[perc: 50%]</code>; <code>[perc: null]</code> lo
          azzera.
        </li>
        <li>
          <b>Date di rilascio</b>: <code>(coll: 15/01/2027)</code> e{" "}
          <code>(prod: 20/01/27)</code>. Senza anno vale l&apos;anno in corso.
        </li>
        <li>
          Il resto della riga e le righe sotto, fino al trattino successivo,
          diventano la <b>nota del ticket</b>. Il testo tra{" "}
          <code>// … //</code> viene escluso.
        </li>
      </ol>

      <div className="ui-tm-help-label">Esempio</div>
      <pre>{`- @Esselunga #ESSPRJ4 (In lavorazione) [perc: 60%] (coll: 15/01/2027)
Completato il flusso BigQuery // da ricontrollare //
In attesa del test di Donatello

- @"Banca Sella" "Report mensile" (In stand-by)
Bloccato in attesa dei dati`}</pre>

      <p className="ui-tm-help-foot">
        <b>Salva e aggiorna ticket</b> (o Ctrl+S) salva la nota, poi scansiona il
        testo, poi aggiorna i ticket trovati: la nota e solo i campi scritti
        nella riga, quelli assenti restano come sono. <b>Scansiona testo</b>{" "}
        mostra cosa verrà aggiornato senza salvare nulla.
      </p>
    </>
  );
}

/** Stato scritto nella riga → effetto sul ticket. */
const STATI_AMMESSI: { testo: string; effetto: string }[] = [
  ...STATO_TICKET_LIST.map((s) => ({
    testo: s,
    effetto: `Stato ${s}; toglie «In lavorazione ora»`,
  })),
  {
    testo: "In lavorazione oggi",
    effetto: "Stato In lavorazione e attiva «In lavorazione ora»",
  },
];

/** Stati mostrati subito; gli altri dietro "Vedi tutti". */
const STATI_PRINCIPALI = [
  "In lavorazione",
  "In lavorazione oggi",
  "Attenzione Business",
  "Attenzione di Andrea",
  "In stand-by",
];

const statiOrdinati = [
  ...STATI_PRINCIPALI.map((t) => STATI_AMMESSI.find((s) => s.testo === t)).filter(
    (s): s is { testo: string; effetto: string } => Boolean(s)
  ),
  ...STATI_AMMESSI.filter((s) => !STATI_PRINCIPALI.includes(s.testo)),
];

const NUMERO_PRINCIPALI = statiOrdinati.filter((s) =>
  STATI_PRINCIPALI.includes(s.testo)
).length;

function ContenutoStati() {
  const [tutti, setTutti] = useState(false);
  const visibili = tutti ? statiOrdinati : statiOrdinati.slice(0, NUMERO_PRINCIPALI);
  const altri = statiOrdinati.length - NUMERO_PRINCIPALI;

  const copia = async (testo: string) => {
    const valore = `(${testo})`;
    try {
      await navigator.clipboard.writeText(valore);
      toast(`Copiato: ${valore}`);
    } catch {
      toast("Copia non riuscita: scrivilo a mano tra parentesi.", "error");
    }
  };

  return (
    <>
      <p className="ui-tm-help-intro">
        Scrivi lo stato tra parentesi nella prima riga del ticket. Vanno bene
        anche maiuscole, minuscole e lettere senza accento:{" "}
        <code>(IN LAVORAZIONE OGGI)</code> e <code>(attivita sospesa)</code>{" "}
        sono validi. Clic su uno stato per copiarlo.
      </p>

      <ul className="ui-tm-stati">
        {visibili.map(({ testo, effetto }, i) => (
          <li key={testo} className={i === NUMERO_PRINCIPALI ? "sep" : undefined}>
            <button type="button" onClick={() => copia(testo)} title="Copia">
              <code>({testo})</code>
              <span>{effetto}</span>
            </button>
          </li>
        ))}
      </ul>

      {altri > 0 && (
        <button
          type="button"
          className="ui-tm-vedi-tutti"
          aria-expanded={tutti}
          onClick={() => setTutti((v) => !v)}
        >
          {tutti ? "Mostra solo i principali" : `Vedi tutti (${altri} in più)`}
        </button>
      )}

      <p className="ui-tm-help-foot">
        Uno stato non in elenco non viene riconosciuto e resta nel testo della
        nota. Senza stato il ticket mantiene stato e «In lavorazione ora» attuali.
      </p>
    </>
  );
}
