"use client";

import { useMemo, useEffect, useRef, useState } from "react";
import BloccoEsterno, { AggiornamentoBlocco } from "@/components/widget/BloccoEsterno";
import type { InfoBlocco } from "@/lib/blocchi";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Check,
  ChevronDown,
  GripVertical,
  LayoutGrid,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Rows3,
  Settings2,
  X,
} from "lucide-react";
import {
  ALTEZZA_RIGA_PX,
  COLONNE_GRIGLIA,
  DEFAULT_HOME_LAYOUT,
  DEFAULT_WIDGET_COLOR,
  ID_CARD_OGGI,
  WIDGET_BY_ID,
  WIDGET_CATALOG,
  WIDGET_COLORS,
  WIDGET_MULTIPLI,
  coloriDellaCard,
  creaCardNota,
  creaCardContatore,
  filtraTicketCard,
  creaCardPersonalizzata,
  creaSezione,
  limitaAltezza,
  limitaLarghezza,
  normalizeLayout,
  normalizzaHex,
  variabiliColoreCard,
  type CustomCardConfig,
  type HomeWidgetId,
  type NotaCardConfig,
  type HomeWidgetLayoutItem,
  type WidgetColor,
} from "@/lib/home-widgets";
import { descriviFiltro } from "@/lib/home-filters";
import {
  WIDGET_COMPONENTS,
  TicketCustom,
  getWidgetCount,
  type HomeData,
} from "./widgets";
import CustomCardEditor from "./CustomCardEditor";
import NotaCard from "./NotaCard";
import NotaCardEditor from "./NotaCardEditor";

type Props = {
  data: HomeData;
};

/** Gap della griglia, in pixel, ai vari breakpoint (vedi globals.css). */
const GAP_DEFAULT = 20;

/* ------------------------------------------------------------------ */
/* Card widget                                                         */
/* ------------------------------------------------------------------ */

function WidgetCard({
  item,
  data,
  editing,
  onRemove,
  onRecolor,
  onEditConfig,
  onResizeStart,
  onResizeMove,
  onResizeEnd,
  sezione,
}: {
  item: HomeWidgetLayoutItem;
  data: HomeData;
  editing: boolean;
  onRemove: (key: string) => void;
  onRecolor: (key: string, color: WidgetColor, hex?: string) => void;
  onEditConfig: (key: string) => void;
  onResizeStart: (key: string, event: React.PointerEvent) => void;
  onResizeMove: (event: React.PointerEvent) => void;
  onResizeEnd: (event: React.PointerEvent) => void;
  /** Solo per i blocchi di card: azioni e numero di card del blocco. */
  sezione?: {
    conteggio: number;
    onToggle: (key: string) => void;
    onRinomina: (key: string, titolo: string) => void;
    onAccordion: (key: string, attivo: boolean) => void;
  };
}) {
  const widget = WIDGET_BY_ID.get(item.id);
  const [titoloSezione, setTitoloSezione] = useState(item.sezioneConfig?.titolo ?? "");
  useEffect(() => {
    setTitoloSezione(item.sezioneConfig?.titolo ?? "");
  }, [item.sezioneConfig?.titolo]);
  const [pannelloColori, setPannelloColori] = useState(false);
  // Blocchi dall'AI: l'ora di aggiornamento sta in alto a destra della card.
  const [infoBlocco, setInfoBlocco] = useState<InfoBlocco | null>(null);
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.key, disabled: !editing });

  if (!widget) return null;

  // Blocco di card: un titolo a tutta larghezza, chiudibile.
  if (item.id === "sezione" && item.sezioneConfig && sezione) {
    const { accordion } = item.sezioneConfig;
    const compresso = accordion && item.sezioneConfig.compresso;
    const rinomina = () => {
      const t = titoloSezione.replace(/\s+/g, " ").trim();
      if (t && t !== item.sezioneConfig?.titolo) sezione.onRinomina(item.key, t);
      else setTitoloSezione(item.sezioneConfig?.titolo ?? "");
    };
    return (
      <div
        ref={setNodeRef}
        style={{
          transform: CSS.Translate.toString(transform),
          transition,
          zIndex: isDragging ? 50 : undefined,
          "--card-col-sm": 2,
          "--card-col-lg": COLONNE_GRIGLIA,
          "--card-row-lg": item.altezza,
        } as React.CSSProperties}
        className={`home-card ui-hsez ${isDragging ? "opacity-40" : ""}`}
        data-compresso={compresso || undefined}
        data-modifica={editing || undefined}
      >
        {editing && (
          <button
            type="button"
            ref={setActivatorNodeRef}
            className="ui-db-grip"
            aria-label={`Trascina il blocco ${item.sezioneConfig.titolo}`}
            {...attributes}
            {...listeners}
          >
            <GripVertical size={16} aria-hidden />
          </button>
        )}
        {editing ? (
          <input
            className="ui-hsez-input"
            value={titoloSezione}
            maxLength={60}
            aria-label="Titolo del blocco"
            onChange={(e) => setTitoloSezione(e.target.value)}
            onBlur={rinomina}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
          />
        ) : accordion ? (
          <button
            type="button"
            className="ui-hsez-t"
            aria-expanded={!compresso}
            onClick={() => sezione.onToggle(item.key)}
            title={compresso ? "Mostra le card del blocco" : "Nascondi le card del blocco"}
          >
            <ChevronDown size={18} className="ui-hsez-chev" aria-hidden />
            <span>{item.sezioneConfig.titolo}</span>
          </button>
        ) : (
          <h2 className="ui-hsez-t ui-hsez-fisso">
            <span>{item.sezioneConfig.titolo}</span>
          </h2>
        )}
        {editing && (
          <label className="ui-db-check shrink-0" title="Il blocco si apre e si chiude con un clic sul titolo">
            <input
              type="checkbox"
              checked={accordion}
              onChange={(e) => sezione.onAccordion(item.key, e.target.checked)}
            />
            Apri/chiudi
          </label>
        )}
        <span className="ui-hsez-n">
          {sezione.conteggio} {sezione.conteggio === 1 ? "card" : "card"}
          {compresso && !editing ? " · nascoste" : ""}
        </span>
        {editing && (
          <button
            type="button"
            onClick={() => onRemove(item.key)}
            className="ui-kc-icon ui-kc-icon-danger"
            aria-label={`Rimuovi il blocco ${item.sezioneConfig.titolo} (le card restano)`}
            title="Rimuovi il blocco (le card restano)"
          >
            <X size={15} aria-hidden />
          </button>
        )}
      </div>
    );
  }

  const isContatore = item.id === "contatore";
  const isCustom = item.id === "ticket_custom" || isContatore;
  const isNota = item.id === "nota_singola";
  const isBlocco = item.id === "blocco_esterno";
  const configurabile = isCustom || isNota;
  const Component = WIDGET_COMPONENTS[item.id];
  const count = getWidgetCount(item.id, data);
  const coloreAttuale = normalizzaHex(item.colorHex) ?? "";

  // Contatori (card Contatore e card personalizzate in "Solo conteggio"): il
  // numero sta nell'intestazione, così si vede anche nella card più piccola.
  const eContatore = isContatore || (isCustom && item.config?.modo === "conteggio");
  // Calcolo diretto (non un hook: qui siamo dopo dei return anticipati).
  const numeroContatore =
    eContatore && item.config
      ? filtraTicketCard(data.tickets, item.config, data.userId, { senzaLimite: true }).length
      : null;

  // Titolo/descrizione: le card configurabili usano la loro configurazione.
  const riassuntoFiltri = isCustom ? descriviFiltro(item.config?.filtri) : "";

  const titolo = isCustom
    ? item.config?.titolo || "Card personalizzata"
    : isNota
      ? item.notaConfig?.titolo || widget.titolo
      : isBlocco
        ? item.bloccoConfig?.titolo || widget.titolo
        : widget.titolo;

  const descrizione = eContatore
    ? riassuntoFiltri || "Tutti i ticket"
    : isCustom
    ? riassuntoFiltri ||
      `${item.config?.modo ?? "lista"} · ${item.config?.limite ?? 15} ticket`
    : isNota
      ? item.notaConfig?.noteId
        ? item.notaConfig.soloLettura
          ? "Nota collegata · sola lettura"
          : "Nota collegata"
        : "Nessuna nota scelta"
      : isBlocco
        ? `Blocco dall'AI · ${item.bloccoConfig?.nome ?? ""}`
        : widget.descrizione;

  return (
    <div
      ref={setNodeRef}
      style={{
        // Translate (non Transform): le card hanno larghezze diverse e lo
        // scale del transform completo le deformerebbe durante il riordino.
        transform: CSS.Translate.toString(transform),
        transition,
        zIndex: isDragging ? 50 : undefined,
        // Su tablet una card larga più di metà griglia occupa due colonne.
        "--card-col-sm": item.larghezza > COLONNE_GRIGLIA / 2 ? 2 : 1,
        "--card-col-lg": item.larghezza,
        "--card-row-lg": item.altezza,
      } as React.CSSProperties}
      className={`home-card ${isDragging ? "opacity-40" : ""}`}
    >
      <div
        style={variabiliColoreCard(item) as React.CSSProperties}
        className={`home-card-surface relative flex h-full min-h-0 flex-col rounded-[var(--radius-md)] border p-5 shadow-[var(--shadow-card)] lg:p-6 ${
          editing ? "border-dashed" : ""
        }`}
      >
        <div
          // In modalità modifica tutta l'intestazione è la maniglia di trascinamento.
          ref={editing ? setActivatorNodeRef : undefined}
          {...(editing ? attributes : {})}
          {...(editing ? listeners : {})}
          className={`mb-4 flex shrink-0 items-start justify-between gap-3 ${
            editing
              ? "cursor-grab touch-none select-none active:cursor-grabbing"
              : ""
          }`}
        >
          <div className={`flex min-w-0 items-start gap-2 ${numeroContatore !== null ? "flex-1" : ""}`}>
            {editing && (
              <GripVertical
                size={16}
                className="mt-0.5 shrink-0 text-[color-mix(in_srgb,var(--ui-fg-2)_60%,transparent)]"
                aria-hidden
              />
            )}

            {numeroContatore !== null ? (
              // Contatore: solo il titolo scelto (max 2 righe) e il numero sotto.
              <div className="ui-hc-cnt min-w-0">
                <h2 className="ui-hcard-title ui-hc-cnt-t" title={titolo}>
                  {titolo}
                </h2>
                <span className="ui-hc-num" aria-label={`${numeroContatore} ticket`}>
                  {numeroContatore}
                </span>
              </div>
            ) : (
            <div className="min-w-0">
              <h2 className="ui-hcard-title truncate">
                {titolo}
              </h2>
              <p
                className="ui-meta m-0 truncate text-[12px] text-[var(--ui-fg-2)]"
                title={descrizione}
              >
                {descrizione}
              </p>
            </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isBlocco && infoBlocco && !editing && (
              <AggiornamentoBlocco iso={infoBlocco.aggiornato_il} />
            )}
            {count !== null && !editing && (
              <span className="ui-hc-num ui-hc-num-sm">{count}</span>
            )}

            {editing && (
              <button
                type="button"
                onClick={() => setPannelloColori((prev) => !prev)}
                onPointerDown={(event) => event.stopPropagation()}
                className={`flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] transition ${
                  pannelloColori
                    ? "bg-[var(--ui-ink-bg)] text-[var(--ui-ink-fg)]"
                    : "bg-[var(--ui-sunken)] text-[var(--ui-fg-2)] hover:bg-[var(--ui-sunken)]"
                }`}
                aria-label="Colore della card"
              >
                <Palette size={13} />
              </button>
            )}

            {editing && configurabile && (
              <button
                type="button"
                onClick={() => onEditConfig(item.key)}
                onPointerDown={(event) => event.stopPropagation()}
                className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] bg-[var(--ui-sunken)] text-[var(--ui-fg-2)] transition hover:bg-[color-mix(in_srgb,var(--ui-link)_8%,transparent)] hover:text-[var(--ui-link)]"
                aria-label="Configura card"
              >
                <Pencil size={13} />
              </button>
            )}

            {editing && (
              <button
                type="button"
                onClick={() => onRemove(item.key)}
                // L'intestazione è la maniglia: fermiamo l'evento per non
                // avviare un trascinamento quando si clicca la X.
                onPointerDown={(event) => event.stopPropagation()}
                className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] bg-[var(--ui-sunken)] text-[var(--ui-fg-2)] transition hover:bg-[color-mix(in_srgb,var(--st-danger)_10%,transparent)] hover:text-[var(--st-danger)]"
                aria-label="Rimuovi card"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {editing && pannelloColori && (
          <div
            className="mb-4 shrink-0 rounded-[var(--radius-md)] border border-[var(--ui-divider)] bg-[var(--ui-card)] p-3"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {WIDGET_COLORS.map((colore) => {
                const anteprima = coloriDellaCard({ color: colore.id });
                const selezionato =
                  !coloreAttuale &&
                  (item.color ?? DEFAULT_WIDGET_COLOR) === colore.id;

                return (
                  <button
                    key={colore.id}
                    type="button"
                    title={colore.label}
                    onClick={() => onRecolor(item.key, colore.id, undefined)}
                    style={{
                      backgroundColor: anteprima.pastiglia,
                      borderColor: anteprima.bordoChiaro,
                    }}
                    className={`h-5 w-5 rounded-full border transition ${
                      selezionato
                        ? "ring-2 ring-[var(--ui-link)] ring-offset-1"
                        : "hover:scale-110"
                    }`}
                    aria-label={`Colore ${colore.label}`}
                  />
                );
              })}
            </div>

            <div className="mt-3 flex items-center gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold uppercase tracking-tight text-[var(--ui-fg-2)]">
                <input
                  type="color"
                  value={coloreAttuale || "#3b82f6"}
                  onChange={(event) =>
                    onRecolor(item.key, item.color ?? DEFAULT_WIDGET_COLOR, event.target.value)
                  }
                  className="h-6 w-8 cursor-pointer rounded border border-[var(--ui-divider)] bg-[var(--ui-card)] p-0.5"
                  aria-label="Colore personalizzato"
                />
                Colore libero
              </label>

              {coloreAttuale && (
                <button
                  type="button"
                  onClick={() =>
                    onRecolor(item.key, item.color ?? DEFAULT_WIDGET_COLOR, undefined)
                  }
                  className="rounded-[var(--radius-md)] bg-[var(--ui-sunken)] px-2 py-1 text-[11px] font-semibold text-[var(--ui-fg-2)] transition hover:bg-[var(--ui-divider)]"
                >
                  Torna alla palette
                </button>
              )}
            </div>

            <p className="mt-2 text-[11px] font-medium text-[var(--ui-fg-2)]">
              Il colore scelto viene velato: lo sfondo resta chiaro e il testo
              leggibile, anche in tema scuro.
            </p>
          </div>
        )}

        {/* Il contenuto scorre dentro l'altezza scelta, senza sbordare. */}
        <div
          className={`min-h-0 flex-1 overflow-y-auto ${
            editing ? "pointer-events-none opacity-60" : ""
          }`}
        >
          {eContatore ? (
            // Contatore: solo titolo e numero, già nell'intestazione.
            null
          ) : isCustom ? (
            <TicketCustom data={data} config={item.config!} />
          ) : isNota ? (
            <NotaCard config={item.notaConfig!} />
          ) : isBlocco && item.bloccoConfig ? (
            <BloccoEsterno
              nome={item.bloccoConfig.nome}
              compatto
              onInfo={setInfoBlocco}
              mostraAggiornamento={false}
            />
          ) : (
            <Component data={data} />
          )}
        </div>

        {editing && (
          <>
            <div className="mt-2 hidden shrink-0 items-center justify-end gap-2 text-[11px] font-semibold uppercase tracking-tight text-[var(--ui-fg-2)] lg:flex">
              {item.larghezza}/{COLONNE_GRIGLIA} col · {item.altezza} righe
            </div>

            {/* Maniglia di ridimensionamento: solo da desktop, dove la
                griglia a 12 colonne e le righe fisse sono attive. */}
            <button
              type="button"
              onPointerDown={(event) => {
                event.stopPropagation();
                onResizeStart(item.key, event);
              }}
              onPointerMove={onResizeMove}
              onPointerUp={onResizeEnd}
              onPointerCancel={onResizeEnd}
              className="absolute bottom-1 right-1 hidden h-5 w-5 cursor-nwse-resize touch-none items-center justify-center rounded text-[var(--ui-fg-2)] transition hover:bg-[var(--ui-sunken)] hover:text-[var(--ui-fg)] lg:flex"
              aria-label="Ridimensiona card"
              title="Trascina per cambiare larghezza e altezza"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
                <path
                  d="M9 1v8H1"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeDasharray="2 2"
                />
              </svg>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

type StatoRidimensiona = {
  key: string;
  startX: number;
  startY: number;
  larghezza: number;
  altezza: number;
  passoColonna: number;
  passoRiga: number;
};

export default function HomeDashboard({ data }: Props) {
  const [layout, setLayout] = useState<HomeWidgetLayoutItem[]>(
    DEFAULT_HOME_LAYOUT
  );
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  /** Chiave della card personalizzata in modifica (null = editor chiuso). */
  const [editKey, setEditKey] = useState<string | null>(null);

  const gridRef = useRef<HTMLDivElement>(null);
  const ridimensionaRef = useRef<StatoRidimensiona | null>(null);
  /** Dimensioni mostrate durante il trascinamento, prima del salvataggio. */
  const [anteprimaResize, setAnteprimaResize] = useState<{
    key: string;
    larghezza: number;
    altezza: number;
  } | null>(null);

  /** Clienti e tipologie realmente presenti nei ticket caricati. */
  const opzioniCliente = useMemo(() => {
    const nomi = new Set<string>();

    for (const ticket of data.tickets) {
      const nome = ticket.clienti?.nome;
      if (nome) nomi.add(String(nome));
    }

    return Array.from(nomi).sort((a, b) => a.localeCompare(b));
  }, [data.tickets]);

  /**
   * La home carica i ticket con `*, clienti(nome)`: l'embed di `profili` non
   * c'è, perché `ticket` ha due chiavi esterne verso quella tabella e
   * PostgREST rifiuta l'embed ambiguo. I profili arrivano quindi come elenco
   * separato e vanno riattaccati qui, altrimenti il filtro per assegnatario
   * e la colonna "Assegnatario" delle card restano sempre vuoti.
   */
  const profiloPerId = useMemo(() => {
    const mappa = new Map<string, Record<string, unknown>>();

    for (const profilo of data.profili ?? []) {
      const id = profilo?.id;
      if (typeof id === "string") mappa.set(id, profilo);
    }

    return mappa;
  }, [data.profili]);

  const datiArricchiti: HomeData = useMemo(() => {
    if (profiloPerId.size === 0) return data;

    return {
      ...data,
      tickets: data.tickets.map((ticket) =>
        ticket.profili
          ? ticket
          : {
              ...ticket,
              profili: profiloPerId.get(String(ticket.assignee ?? "")) ?? null,
            }
      ),
    };
  }, [data, profiloPerId]);

  /** Assegnatari selezionabili nei filtri della card personalizzata. */
  const opzioniAssegnatario = useMemo(() => {
    const nomi = new Set<string>();

    for (const profilo of data.profili ?? []) {
      const nome = profilo?.nome_completo ?? profilo?.nome;
      if (nome) nomi.add(String(nome));
    }

    return Array.from(nomi).sort((a, b) => a.localeCompare(b));
  }, [data.profili]);

  /** Le card lavorano sui ticket già filtrati in cima alla Home (ambito, cliente, tipologia). */
  const datiFiltrati = datiArricchiti;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // Su touch serve una pressione lunga, altrimenti lo scroll diventa un drag.
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  useEffect(() => {
    let annullato = false;

    async function loadLayout() {
      try {
        const res = await fetch("/api/settings/home");
        const json = await res.json();

        if (!annullato && json?.ok) {
          const caricato = normalizeLayout(json.home_widgets);
          // La parte "di oggi" della Home è diventata card: chi aveva già
          // personalizzato la Home la trova in cima, una volta sola.
          const chiave = "myhrm-home-oggi-unita";
          let giaFatto = true;
          try {
            giaFatto = window.localStorage.getItem(chiave) === "1";
          } catch {
            giaFatto = true;
          }
          const mancano = !caricato.some((i) => ID_CARD_OGGI.includes(i.id));
          if (!giaFatto && mancano) {
            const unito = [
              ...DEFAULT_HOME_LAYOUT.map((i) => ({ ...i })),
              ...caricato,
            ];
            setLayout(unito);
            void fetch("/api/settings/home", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ home_widgets: unito }),
            }).catch(() => undefined);
          } else {
            setLayout(caricato);
          }
          try {
            window.localStorage.setItem(chiave, "1");
          } catch {
            /* archivio del browser non disponibile */
          }
        }
      } catch (error) {
        console.warn("Layout home non caricato:", error);
      } finally {
        if (!annullato) setLoaded(true);
      }
    }

    loadLayout();

    return () => {
      annullato = true;
    };
  }, []);

  async function persist(next: HomeWidgetLayoutItem[]) {
    setLayout(next);
    setSaving(true);

    try {
      await fetch("/api/settings/home", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ home_widgets: next }),
      });
    } catch (error) {
      console.error("Salvataggio layout home fallito:", error);
    } finally {
      setSaving(false);
    }
  }

  const disponibili = useMemo(
    // Le card fisse spariscono dal catalogo una volta aggiunte;
    // la card personalizzata resta sempre disponibile (istanze multiple).
    () =>
      WIDGET_CATALOG.filter(
        (widget) =>
          !widget.soloDaWidget &&
          (WIDGET_MULTIPLI.has(widget.id) ||
            !layout.some((i) => i.id === widget.id))
      ),
    [layout]
  );

  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveId(null);

    if (!over || active.id === over.id) return;

    const from = layout.findIndex((item) => item.key === active.id);
    const to = layout.findIndex((item) => item.key === over.id);

    if (from < 0 || to < 0) return;

    persist(arrayMove(layout, from, to));
  }

  /* ---------------------------------------------------------------- */
  /* Ridimensionamento con aggancio alla griglia                       */
  /* ---------------------------------------------------------------- */

  function iniziaRidimensiona(key: string, event: React.PointerEvent) {
    const item = layout.find((i) => i.key === key);
    const griglia = gridRef.current;
    if (!item || !griglia) return;

    const stile = window.getComputedStyle(griglia);
    const gapColonne = parseFloat(stile.columnGap) || GAP_DEFAULT;
    const gapRighe = parseFloat(stile.rowGap) || GAP_DEFAULT;

    // Passo orizzontale = larghezza di una colonna + il gap che la segue.
    const larghezzaColonna =
      (griglia.clientWidth - gapColonne * (COLONNE_GRIGLIA - 1)) /
      COLONNE_GRIGLIA;

    ridimensionaRef.current = {
      key,
      startX: event.clientX,
      startY: event.clientY,
      larghezza: item.larghezza,
      altezza: item.altezza,
      passoColonna: larghezzaColonna + gapColonne,
      passoRiga: ALTEZZA_RIGA_PX + gapRighe,
    };

    setAnteprimaResize({
      key,
      larghezza: item.larghezza,
      altezza: item.altezza,
    });

    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function muoviRidimensiona(event: React.PointerEvent) {
    const stato = ridimensionaRef.current;
    if (!stato || stato.passoColonna <= 0 || stato.passoRiga <= 0) return;

    const colonne = Math.round(
      (event.clientX - stato.startX) / stato.passoColonna
    );
    const righe = Math.round((event.clientY - stato.startY) / stato.passoRiga);

    setAnteprimaResize({
      key: stato.key,
      larghezza: limitaLarghezza(stato.larghezza + colonne),
      altezza: limitaAltezza(stato.altezza + righe),
    });
  }

  function fineRidimensiona(event: React.PointerEvent) {
    const stato = ridimensionaRef.current;
    const anteprima = anteprimaResize;

    ridimensionaRef.current = null;
    setAnteprimaResize(null);

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (!stato || !anteprima) return;

    // Si salva solo se qualcosa è davvero cambiato: un clic sulla maniglia
    // non deve generare una scrittura inutile.
    if (
      anteprima.larghezza === stato.larghezza &&
      anteprima.altezza === stato.altezza
    ) {
      return;
    }

    persist(
      layout.map((item) =>
        item.key === stato.key
          ? {
              ...item,
              larghezza: anteprima.larghezza,
              altezza: anteprima.altezza,
            }
          : item
      )
    );
  }

  function addWidget(id: HomeWidgetId) {
    const widget = WIDGET_BY_ID.get(id);
    if (!widget) return;

    // Le card multiple sono nuove istanze da configurare subito.
    if (id === "ticket_custom" || id === "nota_singola" || id === "contatore") {
      const nuova =
        id === "ticket_custom"
          ? creaCardPersonalizzata()
          : id === "contatore"
            ? creaCardContatore()
            : creaCardNota();

      persist([...layout, nuova]);
      setCatalogOpen(false);
      setEditKey(nuova.key);
      return;
    }

    persist([
      ...layout,
      {
        key: id,
        id,
        larghezza: widget.larghezzaDefault,
        altezza: widget.altezzaDefault,
        color: DEFAULT_WIDGET_COLOR,
      },
    ]);
    setCatalogOpen(false);
  }

  function removeWidget(key: string) {
    persist(layout.filter((item) => item.key !== key));
  }

  function aggiungiSezione() {
    persist([...layout, creaSezione()]);
  }

  function toggleSezione(key: string) {
    persist(
      layout.map((item) =>
        item.key === key && item.sezioneConfig
          ? { ...item, sezioneConfig: { ...item.sezioneConfig, compresso: !item.sezioneConfig.compresso } }
          : item
      )
    );
  }

  function accordionSezione(key: string, attivo: boolean) {
    persist(
      layout.map((item) =>
        item.key === key && item.sezioneConfig
          ? { ...item, sezioneConfig: { ...item.sezioneConfig, accordion: attivo, compresso: attivo ? item.sezioneConfig.compresso : false } }
          : item
      )
    );
  }

  function rinominaSezione(key: string, titolo: string) {
    persist(
      layout.map((item) =>
        item.key === key && item.sezioneConfig ? { ...item, sezioneConfig: { ...item.sezioneConfig, titolo } } : item
      )
    );
  }

  /** Card nascoste perché il loro blocco è chiuso, e quante card ha ogni blocco. */
  const { nascoste, contaSezione } = useMemo(() => {
    const nascoste = new Set<string>();
    const contaSezione = new Map<string, number>();
    let corrente: HomeWidgetLayoutItem | null = null;
    for (const item of layout) {
      if (item.id === "sezione") {
        corrente = item;
        contaSezione.set(item.key, 0);
        continue;
      }
      if (corrente) {
        contaSezione.set(corrente.key, (contaSezione.get(corrente.key) ?? 0) + 1);
        if (corrente.sezioneConfig?.accordion && corrente.sezioneConfig.compresso) nascoste.add(item.key);
      }
    }
    return { nascoste, contaSezione };
  }, [layout]);

  function recolorWidget(key: string, color: WidgetColor, hex?: string) {
    const valido = normalizzaHex(hex);

    persist(
      layout.map((item) => {
        if (item.key !== key) return item;

        const aggiornato: HomeWidgetLayoutItem = { ...item, color };

        if (valido) aggiornato.colorHex = valido;
        else delete aggiornato.colorHex;

        return aggiornato;
      })
    );
  }

  function updateCardConfig(key: string, config: CustomCardConfig) {
    persist(layout.map((item) => (item.key === key ? { ...item, config } : item)));
  }

  function updateNotaConfig(key: string, notaConfig: NotaCardConfig) {
    persist(
      layout.map((item) => (item.key === key ? { ...item, notaConfig } : item))
    );
  }

  const cardInModifica = editKey
    ? layout.find((item) => item.key === editKey)
    : null;

  const activeItem = activeId
    ? layout.find((item) => item.key === activeId)
    : null;
  const activeConfig = activeItem ? WIDGET_BY_ID.get(activeItem.id) : null;
  const activeTitolo =
    activeItem?.id === "ticket_custom"
      ? activeItem.config?.titolo || "Card personalizzata"
      : activeItem?.id === "nota_singola"
        ? activeItem.notaConfig?.titolo || "Nota"
        : activeConfig?.titolo;

  if (!loaded) {
    return (
      <div className="home-grid">
        {[0, 1, 2, 3].map((index) => (
          <div
            key={index}
            style={
              {
                "--card-col-sm": 2,
                "--card-col-lg": 6,
                "--card-row-lg": 7,
              } as React.CSSProperties
            }
            className="home-card animate-pulse rounded-[var(--radius-md)] border border-[var(--ui-divider)] bg-[var(--ui-card)]"
          />
        ))}
      </div>
    );
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="ui-meta m-0 flex items-center gap-2 text-[12px] text-[var(--ui-fg-2)]">
          <LayoutGrid size={14} aria-hidden />
          {editing ? "Stai modificando la Home" : "Le tue card"}
          {saving && <span>· salvataggio…</span>}
        </p>

        <div className="flex flex-wrap items-center gap-2">

          {editing && (
            <>
              <button
                type="button"
                onClick={() => setCatalogOpen((prev) => !prev)}
                className={`ui-btn ui-btn-sm ${catalogOpen ? "ui-btn-ink" : "ui-btn-ghost"}`}
                aria-expanded={catalogOpen}
              >
                <Plus size={14} />
                Aggiungi card
                {disponibili.length > 0 && <span>({disponibili.length})</span>}
              </button>

              <button
                type="button"
                onClick={aggiungiSezione}
                className="ui-btn ui-btn-sm ui-btn-ghost"
                title="Un titolo che raggruppa le card che lo seguono: trascinalo dove vuoi"
              >
                <Rows3 size={14} />
                Nuovo blocco
              </button>

              <button
                type="button"
                onClick={() => persist(DEFAULT_HOME_LAYOUT)}
                className="ui-btn ui-btn-sm ui-btn-ghost"
                title="Torna alla Home predefinita (le card di oggi)"
              >
                <RotateCcw size={14} />
                Ripristina
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              setEditing((prev) => !prev);
              setCatalogOpen(false);
            }}
            className={`ui-btn ui-btn-sm ${editing ? "ui-btn-primary" : "ui-btn-ghost"}`}
            aria-pressed={editing}
          >
            {editing ? <Check size={14} /> : <Settings2 size={14} />}
            {editing ? "Fine" : "Personalizza"}
          </button>
        </div>
      </div>

      {editing && (
        <p className="mb-4 text-[13px] text-[var(--ui-fg-2)]">
          Trascina una card dall&apos;intestazione per riordinarla, oppure
          l&apos;angolo in basso a destra per cambiarne larghezza e altezza.
          Con <b>Nuovo blocco</b> crei un titolo che raggruppa le card che lo
          seguono: fuori dalla modifica si apre e si chiude con un clic.
        </p>
      )}

      {editing && catalogOpen && (
        <div className="ui-card mb-5 !p-4 sm:!p-5">
          {disponibili.length === 0 ? (
            <p className="text-[13px] text-[var(--ui-fg-2)]">
              Hai già aggiunto tutte le card disponibili.
            </p>
          ) : (
            <div className="flex flex-col gap-5">
              {Array.from(new Set(disponibili.map((w) => w.gruppo))).map((gruppo) => (
                <section key={gruppo} aria-label={gruppo}>
                  <h3 className="ui-label mb-2">{gruppo}</h3>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {disponibili
                      .filter((w) => w.gruppo === gruppo)
                      .map((widget) => (
                        <button
                          key={widget.id}
                          type="button"
                          onClick={() => addWidget(widget.id)}
                          className="ui-hcat"
                        >
                          <span className="ui-hcat-t">{widget.titolo}</span>
                          <span className="ui-hcat-d">{widget.descrizione}</span>
                        </button>
                      ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {layout.length === 0 ? (
        <div className="ui-empty">
          <p className="m-0 text-[14px] text-[var(--ui-fg-2)]">
            Nessuna card sulla home.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditing(true);
              setCatalogOpen(true);
            }}
            className="ui-btn ui-btn-sm ui-btn-primary mt-3"
          >
            <Plus size={14} />
            Aggiungi la prima card
          </button>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          // Le card cambiano larghezza e la griglia si ridispone: senza
          // rimisurazione continua le posizioni di rilascio sono sbagliate.
          measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveId(null)}
        >
          <SortableContext
            items={layout.map((item) => item.key)}
            strategy={rectSortingStrategy}
          >
            <div ref={gridRef} className="home-grid">
              {layout.filter((item) => editing || !nascoste.has(item.key)).map((item) => {
                // Durante il trascinamento della maniglia si mostrano le
                // dimensioni in corso, che vengono salvate solo al rilascio.
                const conAnteprima =
                  anteprimaResize && anteprimaResize.key === item.key
                    ? {
                        ...item,
                        larghezza: anteprimaResize.larghezza,
                        altezza: anteprimaResize.altezza,
                      }
                    : item;

                return (
                  <WidgetCard
                    key={item.key}
                    item={conAnteprima}
                    data={datiFiltrati}
                    editing={editing}
                    onRemove={removeWidget}
                    onRecolor={recolorWidget}
                    onEditConfig={setEditKey}
                    onResizeStart={iniziaRidimensiona}
                    onResizeMove={muoviRidimensiona}
                    onResizeEnd={fineRidimensiona}
                    sezione={
                      item.id === "sezione"
                        ? {
                            conteggio: contaSezione.get(item.key) ?? 0,
                            onToggle: toggleSezione,
                            onRinomina: rinominaSezione,
                            onAccordion: accordionSezione,
                          }
                        : undefined
                    }
                  />
                );
              })}
            </div>
          </SortableContext>

          <DragOverlay>
            {activeTitolo && (
              <div className="ui-card !p-5 shadow-[var(--shadow-lg)] ring-1 ring-[var(--ui-link)]">
                <p className="ui-hcard-title m-0">{activeTitolo}</p>
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}

      {cardInModifica?.id === "nota_singola" && cardInModifica.notaConfig && (
        <NotaCardEditor
          config={cardInModifica.notaConfig}
          onSave={(notaConfig) => {
            updateNotaConfig(cardInModifica.key, notaConfig);
            setEditKey(null);
          }}
          onClose={() => setEditKey(null)}
        />
      )}

      {(cardInModifica?.id === "ticket_custom" || cardInModifica?.id === "contatore") && cardInModifica.config && (
        <CustomCardEditor
          config={cardInModifica.config}
          clienti={opzioniCliente}
          assegnatari={opzioniAssegnatario}
          onSave={(config) => {
            updateCardConfig(cardInModifica.key, config);
            setEditKey(null);
          }}
          onClose={() => setEditKey(null)}
          soloConteggio={cardInModifica.id === "contatore"}
        />
      )}
    </div>
  );
}
