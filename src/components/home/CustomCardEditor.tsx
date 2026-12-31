"use client";

import { useMemo, useState } from "react";
import ModalPortal from "@/components/ui/ModalPortal";
import { ArrowDown, ArrowUp, Filter, Plus, Save, Trash2, X } from "lucide-react";
import {
  CAMPI_TICKET_CARD,
  MODI_VISUALIZZAZIONE,
  ORDINAMENTI_CARD,
  etichettaCampoCard,
  type CustomCardConfig,
  type ModoVisualizzazione,
  type OrdinamentoCard,
} from "@/lib/home-widgets";
import {
  CAMPI_FILTRO,
  CAMPO_FILTRO_BY_ID,
  ETICHETTE_OPERATORE,
  OPERATORI_A_ELENCO,
  OPERATORI_PER_TIPO,
  OPERATORI_SENZA_VALORE,
  descriviFiltro,
  nuovaCondizione,
  nuovoGruppo,
  type CampoFiltro,
  type CondizioneFiltro,
  type GruppoFiltri,
  type LogicaFiltro,
  type OperatoreFiltro,
} from "@/lib/home-filters";

type Props = {
  config: CustomCardConfig;
  clienti?: string[];
  assegnatari?: string[];
  onSave: (config: CustomCardConfig) => void;
  onClose: () => void;
  /** Card Contatore: solo titolo e filtri, niente opzioni di elenco. */
  soloConteggio?: boolean;
};

/** Aggiunge o rimuove un valore da un array (toggle). */
function sposta(list: string[], da: number, a: number): string[] {
  if (a < 0 || a >= list.length) return list;
  const copia = [...list];
  const [voce] = copia.splice(da, 1);
  copia.splice(a, 0, voce);
  return copia;
}

function toggle(list: string[], value: string): string[] {
  return list.includes(value)
    ? list.filter((v) => v !== value)
    : [...list, value];
}

export default function CustomCardEditor({
  config,
  clienti = [],
  assegnatari = [],
  onSave,
  onClose,
  soloConteggio = false,
}: Props) {
  const [bozza, setBozza] = useState<CustomCardConfig>(config);

  function patch(p: Partial<CustomCardConfig>) {
    setBozza((prev) => ({ ...prev, ...p }));
  }

  /** Opzioni dei campi che dipendono dai ticket caricati. */
  const opzioniDinamiche = useMemo(
    () => ({ clienti, assegnatari }),
    [clienti, assegnatari]
  );

  function opzioniDelCampo(definizione: CampoFiltro): readonly string[] {
    if (definizione.dinamico === "clienti") return opzioniDinamiche.clienti;
    if (definizione.dinamico === "assegnatari")
      return opzioniDinamiche.assegnatari;
    return definizione.opzioni ?? [];
  }

  /* -------------------------------------------------------------- */
  /* Modifica dei filtri                                             */
  /* -------------------------------------------------------------- */

  function aggiornaGruppi(gruppi: GruppoFiltri[]) {
    patch({ filtri: { ...bozza.filtri, gruppi } });
  }

  function modificaGruppo(idGruppo: string, modifica: Partial<GruppoFiltri>) {
    aggiornaGruppi(
      bozza.filtri.gruppi.map((gruppo) =>
        gruppo.id === idGruppo ? { ...gruppo, ...modifica } : gruppo
      )
    );
  }

  function modificaCondizione(
    idGruppo: string,
    idCondizione: string,
    modifica: Partial<CondizioneFiltro>
  ) {
    aggiornaGruppi(
      bozza.filtri.gruppi.map((gruppo) =>
        gruppo.id !== idGruppo
          ? gruppo
          : {
              ...gruppo,
              condizioni: gruppo.condizioni.map((condizione) =>
                condizione.id === idCondizione
                  ? { ...condizione, ...modifica }
                  : condizione
              ),
            }
      )
    );
  }

  /**
   * Cambiando campo cambiano gli operatori ammessi: si riparte dal primo
   * valido e si azzerano i valori, che appartenevano al campo precedente.
   */
  function cambiaCampo(idGruppo: string, idCondizione: string, campo: string) {
    const definizione = CAMPO_FILTRO_BY_ID.get(campo);
    if (!definizione) return;

    modificaCondizione(idGruppo, idCondizione, {
      campo,
      operatore: OPERATORI_PER_TIPO[definizione.tipo][0],
      valori: [],
      valore: "",
    });
  }

  function rimuoviCondizione(idGruppo: string, idCondizione: string) {
    const gruppo = bozza.filtri.gruppi.find((g) => g.id === idGruppo);
    if (!gruppo) return;

    const condizioni = gruppo.condizioni.filter((c) => c.id !== idCondizione);

    // Un gruppo rimasto senza condizioni non serve a nulla: si elimina,
    // altrimenti con logica OR farebbe passare tutti i ticket.
    if (condizioni.length === 0) {
      aggiornaGruppi(bozza.filtri.gruppi.filter((g) => g.id !== idGruppo));
      return;
    }

    modificaGruppo(idGruppo, { condizioni });
  }

  const totaleCondizioni = bozza.filtri.gruppi.reduce(
    (totale, gruppo) => totale + gruppo.condizioni.length,
    0
  );

  const riassunto = descriviFiltro(bozza.filtri);

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[120] overflow-y-auto bg-black/50 p-4"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="mx-auto my-4 flex max-h-[calc(100vh-2rem)] w-full max-w-3xl flex-col overflow-hidden rounded-[var(--radius-md)] bg-[var(--ui-card)] shadow-[var(--shadow-lg)]"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--ui-divider)] px-6 py-4">
            <h2 className="text-lg font-semibold text-[var(--ui-fg)]">
              {soloConteggio ? "Configura il contatore" : "Configura la card"}
            </h2>
            <button
              onClick={onClose}
              className="rounded-[var(--radius-md)] p-2 text-[var(--ui-fg-2)] hover:bg-[var(--ui-sunken)] hover:text-[var(--ui-fg)]"
              aria-label="Chiudi"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-6">
            {/* Titolo */}
            <Campo label="Titolo della card">
              <input
                value={bozza.titolo}
                onChange={(e) => patch({ titolo: e.target.value })}
                placeholder="Es. I miei incident urgenti"
                className={inputClass}
              />
            </Campo>

            {/* Ambito */}
            <div className="flex flex-wrap gap-2">
              <Toggle
                attivo={bozza.soloMiei}
                onClick={() => patch({ soloMiei: !bozza.soloMiei })}
              >
                Solo i miei ticket
              </Toggle>
              <Toggle
                attivo={bozza.soloAperti}
                onClick={() => patch({ soloAperti: !bozza.soloAperti })}
              >
                Solo ticket aperti
              </Toggle>
            </div>

            {/* Costruttore di filtri */}
            <div className="rounded-[var(--radius-md)] border border-[var(--ui-divider)] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[12px] font-medium text-[var(--ui-fg-2)]">
                  <Filter className="h-3.5 w-3.5" />
                  Filtri
                  {totaleCondizioni === 0 && (
                    <span className="font-semibold normal-case tracking-normal text-[color-mix(in_srgb,var(--ui-fg-2)_60%,transparent)]">
                      nessuno: la card mostra tutti i ticket
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    aggiornaGruppi([...bozza.filtri.gruppi, nuovoGruppo()])
                  }
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--ui-sunken)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--ui-fg)] transition hover:bg-[var(--ui-divider)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Aggiungi gruppo
                </button>
              </div>

              {bozza.filtri.gruppi.length === 0 ? (
                <p className="text-xs font-medium text-[var(--ui-fg-2)]">
                  Aggiungi un gruppo per iniziare a filtrare. Dentro un gruppo
                  le condizioni si combinano fra loro, e i gruppi fra loro.
                </p>
              ) : (
                <div className="space-y-3">
                  {bozza.filtri.gruppi.map((gruppo, indiceGruppo) => (
                    <div key={gruppo.id}>
                      {indiceGruppo > 0 && (
                        <div className="mb-3 flex justify-center">
                          <SelettoreLogica
                            valore={bozza.filtri.logica}
                            onChange={(logica) =>
                              patch({ filtri: { ...bozza.filtri, logica } })
                            }
                            etichette={["E anche", "OPPURE"]}
                          />
                        </div>
                      )}

                      <div className="rounded-[var(--radius-md)] border border-[var(--ui-divider)] bg-[var(--ui-sunken)] p-3">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="text-[12px] font-medium text-[var(--ui-fg-2)]">
                            Gruppo {indiceGruppo + 1}
                          </span>

                          <button
                            type="button"
                            onClick={() =>
                              aggiornaGruppi(
                                bozza.filtri.gruppi.filter(
                                  (g) => g.id !== gruppo.id
                                )
                              )
                            }
                            className="rounded-[var(--radius-md)] p-1 text-[color-mix(in_srgb,var(--ui-fg-2)_60%,transparent)] transition hover:bg-[color-mix(in_srgb,var(--st-danger)_10%,transparent)] hover:text-[var(--st-danger)]"
                            aria-label="Elimina gruppo"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="space-y-2">
                          {gruppo.condizioni.map((condizione, indice) => {
                            const definizione =
                              CAMPO_FILTRO_BY_ID.get(condizione.campo) ??
                              CAMPI_FILTRO[0];
                            const operatoriAmmessi =
                              OPERATORI_PER_TIPO[definizione.tipo];
                            const opzioni = opzioniDelCampo(definizione);

                            return (
                              <div key={condizione.id}>
                                {indice > 0 && (
                                  <div className="mb-2 flex justify-start pl-1">
                                    <SelettoreLogica
                                      valore={gruppo.logica}
                                      onChange={(logica) =>
                                        modificaGruppo(gruppo.id, { logica })
                                      }
                                      etichette={["E", "OPPURE"]}
                                      compatto
                                    />
                                  </div>
                                )}

                                <div className="rounded-[var(--radius-md)] border border-[var(--ui-divider)] bg-[var(--ui-card)] p-2.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <select
                                      value={condizione.campo}
                                      onChange={(e) =>
                                        cambiaCampo(
                                          gruppo.id,
                                          condizione.id,
                                          e.target.value
                                        )
                                      }
                                      className={selectPiccolo}
                                    >
                                      {CAMPI_FILTRO.map((campo) => (
                                        <option
                                          key={campo.campo}
                                          value={campo.campo}
                                        >
                                          {campo.label}
                                        </option>
                                      ))}
                                    </select>

                                    <select
                                      value={condizione.operatore}
                                      onChange={(e) =>
                                        modificaCondizione(
                                          gruppo.id,
                                          condizione.id,
                                          {
                                            operatore: e.target
                                              .value as OperatoreFiltro,
                                            valori: [],
                                            valore: "",
                                          }
                                        )
                                      }
                                      className={selectPiccolo}
                                    >
                                      {operatoriAmmessi.map((operatore) => (
                                        <option key={operatore} value={operatore}>
                                          {ETICHETTE_OPERATORE[operatore]}
                                        </option>
                                      ))}
                                    </select>

                                    <ValoreCondizione
                                      definizione={definizione}
                                      condizione={condizione}
                                      opzioni={opzioni}
                                      onChange={(modifica) =>
                                        modificaCondizione(
                                          gruppo.id,
                                          condizione.id,
                                          modifica
                                        )
                                      }
                                    />

                                    <button
                                      type="button"
                                      onClick={() =>
                                        rimuoviCondizione(
                                          gruppo.id,
                                          condizione.id
                                        )
                                      }
                                      className="ml-auto rounded-[var(--radius-md)] p-1.5 text-[color-mix(in_srgb,var(--ui-fg-2)_60%,transparent)] transition hover:bg-[color-mix(in_srgb,var(--st-danger)_10%,transparent)] hover:text-[var(--st-danger)]"
                                      aria-label="Elimina condizione"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            modificaGruppo(gruppo.id, {
                              condizioni: [
                                ...gruppo.condizioni,
                                nuovaCondizione(),
                              ],
                            })
                          }
                          className="mt-2 inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-2 py-1 text-[12px] font-medium text-[var(--ui-fg-2)] transition hover:bg-[var(--ui-sunken)]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Aggiungi condizione
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {riassunto && (
                <p className="mt-3 rounded-[var(--radius-md)] bg-[color-mix(in_srgb,var(--ui-link)_8%,transparent)] px-3 py-2 text-[12px] font-medium leading-relaxed text-[var(--ui-link)]">
                  Mostra i ticket dove {riassunto}
                </p>
              )}
            </div>

            {/* Visualizzazione (non per il Contatore: mostra solo il numero) */}
            {!soloConteggio && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Campo label="Come vederli">
                <select
                  value={bozza.modo}
                  onChange={(e) =>
                    patch({ modo: e.target.value as ModoVisualizzazione })
                  }
                  className={inputClass}
                >
                  {MODI_VISUALIZZAZIONE.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </Campo>

              <Campo label="Ordina per">
                <select
                  value={bozza.ordina}
                  onChange={(e) =>
                    patch({ ordina: e.target.value as OrdinamentoCard })
                  }
                  className={inputClass}
                >
                  {ORDINAMENTI_CARD.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </Campo>

              <Campo label="Max ticket">
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={bozza.limite}
                  onChange={(e) =>
                    patch({
                      limite: Math.min(
                        100,
                        Math.max(1, parseInt(e.target.value) || 15)
                      ),
                    })
                  }
                  className={inputClass}
                />
              </Campo>
            </div>

            )}

            {/* Informazioni da mostrare, nell'ordine scelto */}
            {!soloConteggio && bozza.modo !== "conteggio" && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="ui-label m-0">Informazioni da mostrare</p>
                  <span className="text-[12px] text-[var(--ui-fg-2)]">
                    {bozza.modo === "tabella"
                      ? "Una colonna per informazione, in quest'ordine"
                      : "TAG e titolo in testa, le altre sotto, in quest'ordine"}
                  </span>
                </div>

                {bozza.campi.length === 0 ? (
                  <p className="m-0 text-[13px] text-[var(--ui-fg-2)]">
                    Nessuna informazione scelta: verranno mostrati TAG e titolo.
                  </p>
                ) : (
                  <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
                    {bozza.campi.map((campo, i) => (
                      <li
                        key={campo}
                        className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--ui-divider)] bg-[var(--ui-sunken)] px-3 py-1.5"
                      >
                        <span className="ui-meta w-5 text-[12px] text-[var(--ui-fg-2)]">{i + 1}</span>
                        <span className="flex-1 text-[13px] text-[var(--ui-fg)]">{etichettaCampoCard(campo)}</span>
                        <button
                          type="button"
                          className="ui-kc-icon"
                          disabled={i === 0}
                          onClick={() => patch({ campi: sposta(bozza.campi, i, i - 1) })}
                          aria-label={`Sposta ${etichettaCampoCard(campo)} prima`}
                        >
                          <ArrowUp size={14} aria-hidden />
                        </button>
                        <button
                          type="button"
                          className="ui-kc-icon"
                          disabled={i === bozza.campi.length - 1}
                          onClick={() => patch({ campi: sposta(bozza.campi, i, i + 1) })}
                          aria-label={`Sposta ${etichettaCampoCard(campo)} dopo`}
                        >
                          <ArrowDown size={14} aria-hidden />
                        </button>
                        <button
                          type="button"
                          className="ui-kc-icon ui-kc-icon-danger"
                          onClick={() => patch({ campi: bozza.campi.filter((c) => c !== campo) })}
                          aria-label={`Togli ${etichettaCampoCard(campo)}`}
                        >
                          <X size={14} aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ol>
                )}

                {CAMPI_TICKET_CARD.some((c) => !bozza.campi.includes(c)) && (
                  <div>
                    <p className="m-0 mb-1.5 text-[12px] text-[var(--ui-fg-2)]">Aggiungi</p>
                    <div className="flex flex-wrap gap-1.5">
                      {CAMPI_TICKET_CARD.filter((c) => !bozza.campi.includes(c)).map((campo) => (
                        <button
                          key={campo}
                          type="button"
                          className="ui-chip"
                          onClick={() => patch({ campi: [...bozza.campi, campo] })}
                        >
                          <Plus size={12} aria-hidden /> {etichettaCampoCard(campo)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {bozza.modo === "lista" && (
                  <label className="flex items-center gap-2 text-[13px] text-[var(--ui-fg)]">
                    <input
                      type="checkbox"
                      checked={bozza.mostraEtichette}
                      onChange={(e) => patch({ mostraEtichette: e.target.checked })}
                    />
                    Mostra il nome dell&apos;informazione (es. &quot;Stato: In lavorazione&quot;)
                  </label>
                )}
              </div>
            )}
          </div>

          <div className="flex shrink-0 justify-end gap-2 border-t border-[var(--ui-divider)] px-6 py-4">
            <button
              onClick={onClose}
              className="rounded-[var(--radius-md)] border border-[var(--ui-divider)] px-4 py-2 text-sm font-semibold text-[var(--ui-fg)] hover:bg-[var(--ui-sunken)]"
            >
              Annulla
            </button>
            <button
              onClick={() => onSave(soloConteggio ? { ...bozza, modo: "conteggio" } : bozza)}
              className="flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--cobalt-500)] px-4 py-2 text-sm font-semibold text-[var(--ui-ink-fg)] hover:bg-[var(--cobalt-600)]"
            >
              <Save className="h-4 w-4" />
              Salva card
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

/* ------------------------------------------------------------------ */
/* Valore di una condizione                                            */
/* ------------------------------------------------------------------ */

function ValoreCondizione({
  definizione,
  condizione,
  opzioni,
  onChange,
}: {
  definizione: CampoFiltro;
  condizione: CondizioneFiltro;
  opzioni: readonly string[];
  onChange: (modifica: Partial<CondizioneFiltro>) => void;
}) {
  if (OPERATORI_SENZA_VALORE.includes(condizione.operatore)) {
    return null;
  }

  if (OPERATORI_A_ELENCO.includes(condizione.operatore) && opzioni.length > 0) {
    return (
      <div className="flex flex-wrap gap-1">
        {opzioni.map((opzione) => {
          const attivo = condizione.valori.includes(opzione);

          return (
            <button
              key={opzione}
              type="button"
              onClick={() =>
                onChange({ valori: toggle(condizione.valori, opzione) })
              }
              className={`rounded-[var(--radius-md)] px-2 py-1 text-[12px] font-medium transition ${
                attivo
                  ? "bg-[var(--ui-ink-bg)] text-[var(--ui-ink-fg)]"
                  : "bg-[var(--ui-sunken)] text-[var(--ui-fg-2)] hover:bg-[var(--ui-divider)]"
              }`}
            >
              {opzione}
            </button>
          );
        })}

        {opzioni.length === 0 && (
          <span className="text-[12px] text-[var(--ui-fg-2)]">
            Nessun valore disponibile
          </span>
        )}
      </div>
    );
  }

  // "è uno di" su un campo libero: si scrivono i valori separati da virgola.
  if (OPERATORI_A_ELENCO.includes(condizione.operatore)) {
    return (
      <input
        value={condizione.valori.join(", ")}
        onChange={(e) =>
          onChange({
            valori: e.target.value
              .split(",")
              .map((v) => v.trim())
              .filter(Boolean),
          })
        }
        placeholder="valori separati da virgola"
        className={inputPiccolo}
      />
    );
  }

  if (
    condizione.operatore === "ultimi_giorni" ||
    condizione.operatore === "oltre_giorni"
  ) {
    return (
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          min={0}
          value={condizione.valore}
          onChange={(e) => onChange({ valore: e.target.value })}
          placeholder="15"
          className={`${inputPiccolo} w-20`}
        />
        <span className="text-[12px] font-medium text-[var(--ui-fg-2)]">giorni</span>
      </div>
    );
  }

  if (definizione.tipo === "data") {
    return (
      <input
        type="date"
        value={condizione.valore}
        onChange={(e) => onChange({ valore: e.target.value })}
        className={inputPiccolo}
      />
    );
  }

  if (definizione.tipo === "numero") {
    return (
      <input
        type="number"
        value={condizione.valore}
        onChange={(e) => onChange({ valore: e.target.value })}
        className={`${inputPiccolo} w-24`}
      />
    );
  }

  return (
    <input
      value={condizione.valore}
      onChange={(e) => onChange({ valore: e.target.value })}
      placeholder="testo da cercare"
      className={inputPiccolo}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Helper                                                             */
/* ------------------------------------------------------------------ */

const inputClass =
  "w-full rounded-[var(--radius-md)] border border-[var(--ui-divider)] bg-[var(--ui-card)] px-3 py-2 text-sm outline-none focus:border-[var(--ui-link)]";

const inputPiccolo =
  "rounded-[var(--radius-md)] border border-[var(--ui-divider)] bg-[var(--ui-card)] px-2 py-1 text-[12px] outline-none focus:border-[var(--ui-link)]";

const selectPiccolo =
  "rounded-[var(--radius-md)] border border-[var(--ui-divider)] bg-[var(--ui-card)] px-2 py-1 text-[12px] font-medium text-[var(--ui-fg)] outline-none focus:border-[var(--ui-link)]";

function SelettoreLogica({
  valore,
  onChange,
  etichette,
  compatto = false,
}: {
  valore: LogicaFiltro;
  onChange: (logica: LogicaFiltro) => void;
  etichette: [string, string];
  compatto?: boolean;
}) {
  return (
    <div
      className={`inline-flex overflow-hidden rounded-[var(--radius-md)] border border-[var(--ui-divider)] bg-[var(--ui-card)] ${
        compatto ? "text-[12px]" : "text-[12px]"
      }`}
    >
      {(["and", "or"] as LogicaFiltro[]).map((logica, indice) => (
        <button
          key={logica}
          type="button"
          onClick={() => onChange(logica)}
          className={`px-2 py-0.5 font-semibold transition ${
            valore === logica
              ? "bg-[var(--ui-ink-bg)] text-[var(--ui-ink-fg)]"
              : "text-[var(--ui-fg-2)] hover:bg-[var(--ui-sunken)]"
          }`}
        >
          {etichette[indice]}
        </button>
      ))}
    </div>
  );
}

function Campo({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1 block text-[12px] font-medium text-[var(--ui-fg-2)]">
        {label}
      </label>
      {children}
    </div>
  );
}

function Toggle({
  attivo,
  onClick,
  children,
}: {
  attivo: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-[var(--radius-md)] px-3 py-2 text-xs font-semibold transition ${
        attivo
          ? "bg-[var(--cobalt-500)] text-[var(--ui-ink-fg)]"
          : "bg-[var(--ui-sunken)] text-[var(--ui-fg-2)] hover:bg-[var(--ui-divider)]"
      }`}
    >
      {children}
    </button>
  );
}
