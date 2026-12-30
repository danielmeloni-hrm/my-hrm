"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase";
import {
  Activity,
  LayoutDashboard,
  Search,
  Settings2,
  User,
  Users,
} from "lucide-react";
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
  KeyboardSensor,
  useDroppable,
  closestCenter,
  DragOverlay,
} from "@dnd-kit/core";
import {
  SortableContext,
  horizontalListSortingStrategy,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";

import TicketCard, { Ticket } from "@/components/ticket/TicketCard";
import TicketDragPreview from "@/components/ticket/TicketDragPreview";
import TicketDetailModal from "@/components/ticket/TicketDetailModal";

import AppPage from "@/components/ui/AppPage";
import AppCard from "@/components/ui/AppCard";
import Drawer from "@/components/ui/Drawer";
import { useRealtimeTable } from "@/hooks/useRealtimeTable";
import { sendTicketChangeNotification } from "@/lib/ticket-notifications";

const supabase = createClient();

type BoardColumn = {
  id: string;
  label: string;
  group: string;
  bgColorClass: string;
  textColorClass: string;
};

type SortMode = "priorita" | "n_tag";

const allBoardColumns: BoardColumn[] = [
  {
    id: "attivita-sospesa",
    label: "Attività Sospesa",
    group: "To-do",
    bgColorClass: "bg-zinc-100",
    textColorClass: "text-zinc-700",
  },
  {
    id: "non-iniziato",
    label: "Non Iniziato",
    group: "To-do",
    bgColorClass: "bg-zinc-100",
    textColorClass: "text-zinc-700",
  },
  {
    id: "in-stand-by",
    label: "In stand-by",
    group: "To-do",
    bgColorClass: "bg-zinc-100",
    textColorClass: "text-zinc-700",
  },
  {
    id: "in-lavorazione",
    label: "In lavorazione",
    group: "In progress",
    bgColorClass: "bg-blue-100",
    textColorClass: "text-blue-700",
  },
  {
    id: "in-attesa-sviluppo",
    label: "In attesa Sviluppo",
    group: "In progress",
    bgColorClass: "bg-amber-100",
    textColorClass: "text-amber-700",
  },
  {
    id: "in-attesa-risposta-sviluppatore",
    label: "In attesa risposta Sviluppatore",
    group: "In progress",
    bgColorClass: "bg-amber-100",
    textColorClass: "text-amber-700",
  },
  {
    id: "attenzione-business",
    label: "Attenzione Business",
    group: "In progress",
    bgColorClass: "bg-violet-100",
    textColorClass: "text-violet-700",
  },
  {
    id: "attenzione-di-andrea",
    label: "Attenzione di Andrea",
    group: "In progress",
    bgColorClass: "bg-pink-100",
    textColorClass: "text-pink-700",
  },
  {
    id: "completato-in-attesa-di-chiusura",
    label: "Completato - In attesa di chiusura",
    group: "Complete",
    bgColorClass: "bg-emerald-100",
    textColorClass: "text-emerald-700",
  },
  {
    id: "completato",
    label: "Completato",
    group: "Complete",
    bgColorClass: "bg-emerald-100",
    textColorClass: "text-emerald-700",
  },
];

const statusToColumnId: Record<string, string> = {
  "Attività Sospesa": "attivita-sospesa",
  "Non Iniziato": "non-iniziato",
  "In stand-by": "in-stand-by",
  "In lavorazione": "in-lavorazione",
  "In attesa Sviluppo": "in-attesa-sviluppo",
  "In attesa risposta Sviluppatore": "in-attesa-risposta-sviluppatore",
  "Attenzione Business": "attenzione-business",
  "Attenzione di Andrea": "attenzione-di-andrea",
  "Completato - In attesa di chiusura": "completato-in-attesa-di-chiusura",
  Completato: "completato",
};

const columnIdToStatus: Record<string, string> = {
  "attivita-sospesa": "Attività Sospesa",
  "non-iniziato": "Non Iniziato",
  "in-stand-by": "In stand-by",
  "in-lavorazione": "In lavorazione",
  "in-attesa-sviluppo": "In attesa Sviluppo",
  "in-attesa-risposta-sviluppatore": "In attesa risposta Sviluppatore",
  "attenzione-business": "Attenzione Business",
  "attenzione-di-andrea": "Attenzione di Andrea",
  "completato-in-attesa-di-chiusura": "Completato - In attesa di chiusura",
  completato: "Completato",
};

const ui = {
  label: "text-[11px] font-black uppercase tracking-widest text-gray-400",
};

const zoomStyles = {
  1: { colWidth: 280, padding: "p-3", title: "text-sm" },
  2: { colWidth: 320, padding: "p-3", title: "text-[13px]" },
  3: { colWidth: 360, padding: "p-2", title: "text-base" },
  4: { colWidth: 400, padding: "p-[18px]", title: "text-lg" },
  5: { colWidth: 440, padding: "p-5", title: "text-xl" },
} as const;

function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

function getDaysDiff(date?: string | null) {
  if (!date) return 999;

  const d = new Date(date);

  if (Number.isNaN(d.getTime())) return 999;

  return Math.floor(
    (new Date().getTime() - d.getTime()) / (1000 * 60 * 60 * 24)
  );
}

function formatDateShort(date?: string | null) {
  if (!date) return "Mai";

  const d = new Date(date);

  return d.toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "2-digit",
  });
}

function visibleColumnsArrayToMap(columnIds?: string[] | null) {
  const defaultMap = allBoardColumns.reduce((acc, col) => {
    acc[col.id] = true;
    return acc;
  }, {} as Record<string, boolean>);

  if (!Array.isArray(columnIds) || columnIds.length === 0) {
    return defaultMap;
  }

  const allFalseMap = allBoardColumns.reduce((acc, col) => {
    acc[col.id] = false;
    return acc;
  }, {} as Record<string, boolean>);

  for (const id of columnIds) {
    if (id in allFalseMap) {
      allFalseMap[id] = true;
    }
  }

  return allFalseMap;
}

function visibleColumnsMapToArray(columns: Record<string, boolean>) {
  return allBoardColumns
    .map((col) => col.id)
    .filter((id) => columns[id] !== false);
}

function extractTagNumber(tag?: string | null) {
  if (!tag) return 0;

  const match = String(tag).match(/\d+/);

  return match ? parseInt(match[0], 10) : 0;
}

function DroppableColumn({
  id,
  children,
}: {
  id: string;
  bgColorClass?: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <div
      ref={setNodeRef}
      className="ui-wk-drop flex-1 min-h-[420px]"
      data-over={isOver}
    >
      {children}
    </div>
  );
}

/**
 * Riquadro "In lavorazione oggi" sopra le colonne: ticket in stato
 * "In lavorazione" con il flag "in lavorazione ora" attivo. Ci si può
 * trascinare una scheda: diventa "In lavorazione" con il flag acceso.
 */
const OGGI_ID = "in-lavorazione-oggi";

function isInLavorazioneOggi(t: { columnId: string; in_lavorazione_ora?: boolean | null }) {
  return t.columnId === "in-lavorazione" && Boolean(t.in_lavorazione_ora);
}

function DroppableOggi({ children }: { children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: OGGI_ID });

  return (
    <div ref={setNodeRef} className="ui-wk-drop row ui-oggi-drop" data-over={isOver}>
      {children}
    </div>
  );
}

/** Colore del pallino della colonna, dai toni di stato del design system. */
function tonoColonna(id: string) {
  if (id === "in-lavorazione") return "work";
  if (id.startsWith("in-attesa")) return "warn";
  if (id.startsWith("attenzione")) return "danger";
  if (id.startsWith("completato")) return "ok";
  return "idle";
}

export default function SprintBoardRefactor() {
  const [isMounted, setIsMounted] = useState(false);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCliente, setSelectedCliente] = useState("Tutti");
  const [selectedSprint, setSelectedSprint] = useState<
    "Sprint" | "Backlog" | "Tutti"
  >("Sprint");
  const [filterOnlyExpired, setFilterOnlyExpired] = useState(false);
  const [filterMe, setFilterMe] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [zoomLevel] = useState<1 | 2 | 3 | 4 | 5>(2);
  const [sortMode, setSortMode] = useState<SortMode>("priorita");

  const [activeTicket, setActiveTicket] = useState<Ticket | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);

  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>(
    () =>
      allBoardColumns.reduce((acc, col) => {
        acc[col.id] = true;
        return acc;
      }, {} as Record<string, boolean>)
  );

  const currentStyles = zoomStyles[zoomLevel];

  useEffect(() => {
    setIsMounted(true);

    async function loadData() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      setCurrentUserId(user?.id ?? null);

      if (user?.id) {
        const { data: profileData, error: profileError } = await supabase
          .from("profili")
          .select("kanban_columns")
          .eq("id", user.id)
          .single();

        if (profileError) {
          console.error(
            "Errore caricamento kanban_columns:",
            profileError.message
          );
        } else {
          setVisibleColumns(
            visibleColumnsArrayToMap(profileData?.kanban_columns)
          );
        }
      }

      const { data, error } = await supabase
        .from("ticket")
        .select(
          "*, clienti:cliente_id(id, nome), profili:assignee(id, nome, nome_completo)"
        );

      if (error) {
        console.error("Errore caricamento ticket:", error.message);
        return;
      }

      if (data) {
        setTickets(
          data.map((t: any) => ({
            ...t,
            columnId: statusToColumnId[t.stato] || "non-iniziato",
          }))
        );
      }
    }

    loadData();
  }, []);

  useRealtimeTable({
    supabase,
    table: "ticket",
    onChange: async (payload) => {
      if (payload.eventType === "UPDATE") {
        const updatedPatch: Partial<Ticket> = {
          ...(payload.new as Partial<Ticket>),
          columnId:
            statusToColumnId[(payload.new as any).stato] || "non-iniziato",
        };

        setTickets((current) =>
          current.map((t) =>
            t.id === (payload.new as any).id
              ? ({ ...t, ...updatedPatch } as Ticket)
              : t
          )
        );

        setSelectedTicket((current) =>
          current?.id === (payload.new as any).id
            ? ({ ...current, ...updatedPatch } as Ticket)
            : current
        );
        return;
      }

      if (payload.eventType === "INSERT") {
        // Il payload non include le join: ricarico il singolo ticket
        const { data, error } = await supabase
          .from("ticket")
          .select(
            "*, clienti:cliente_id(id, nome), profili:assignee(id, nome, nome_completo)"
          )
          .eq("id", (payload.new as any).id)
          .maybeSingle();

        if (error || !data) return;

        setTickets((current) => {
          if (current.some((t) => t.id === data.id)) return current;
          return [
            ...current,
            {
              ...data,
              columnId: statusToColumnId[data.stato] || "non-iniziato",
            } as Ticket,
          ];
        });
        return;
      }

      if (payload.eventType === "DELETE") {
        const deletedId = (payload.old as any)?.id;
        if (!deletedId) return;

        setTickets((current) => current.filter((t) => t.id !== deletedId));
        setSelectedTicket((current) =>
          current?.id === deletedId ? null : current
        );
      }
    },
  });

  const saveKanbanColumns = async (
    nextVisibleColumns: Record<string, boolean>
  ) => {
    setVisibleColumns(nextVisibleColumns);

    if (!currentUserId) return;

    const kanbanColumns = visibleColumnsMapToArray(nextVisibleColumns);

    const { error } = await supabase
      .from("profili")
      .update({ kanban_columns: kanbanColumns })
      .eq("id", currentUserId);

    if (error) {
      console.error("Errore salvataggio kanban_columns:", error.message);
    }
  };

  const handleUpdateTicket = async (id: string, patch: Partial<Ticket>) => {
    setTickets((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
    );

    setSelectedTicket((prev) =>
      prev?.id === id ? ({ ...prev, ...patch } as Ticket) : prev
    );

    const { columnId, ...supabasePatch } = patch;

    if (Object.keys(supabasePatch).length === 0) return true;

    const { error } = await supabase
      .from("ticket")
      .update(supabasePatch)
      .eq("id", id);

    if (error) {
      console.error("Errore salvataggio:", error.message);
      return false;
    }

    // Notifica realtime agli assegnatari (ticket pre-modifica + patch)
    const previousTicket = tickets.find((t) => t.id === id);
    void sendTicketChangeNotification(
      supabase,
      { ...(previousTicket ?? {}), id },
      supabasePatch
    );

    return true;
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor)
  );

  // Ticket originale a inizio drag, per ripristino su annullamento/errore
  const dragOriginRef = useRef<Ticket | null>(null);

  // Risolve l'id di drop (colonna o ticket) nell'id colonna
  // Restituisce la colonna di destinazione, oppure OGGI_ID per il riquadro
  // "In lavorazione oggi".
  const resolveColumnId = (overId: string): string | null => {
    if (overId === OGGI_ID) return OGGI_ID;
    if (columnIdToStatus[overId]) return overId;
    const overTicket = tickets.find((t) => t.id === overId);
    if (!overTicket) return null;
    return isInLavorazioneOggi(overTicket) ? OGGI_ID : overTicket.columnId;
  };

  /** Dove si trova un ticket sulla board: una colonna o il riquadro "oggi". */
  const posizioneTicket = (t: Ticket) =>
    isInLavorazioneOggi(t) ? OGGI_ID : t.columnId;

  const handleDragStart = (event: DragStartEvent) => {
    const activeId = String(event.active.id);
    const ticket = tickets.find((t) => t.id === activeId) || null;
    setActiveTicket(ticket);
    dragOriginRef.current = ticket ? { ...ticket } : null;
  };

  // Sposta la card tra colonne in tempo reale durante il drag (solo stato locale)
  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;

    if (!over) return;

    const activeId = String(active.id);
    const targetColId = resolveColumnId(String(over.id));

    if (!targetColId) return;

    setTickets((prev) => {
      const dragged = prev.find((t) => t.id === activeId);
      if (!dragged || posizioneTicket(dragged) === targetColId) return prev;
      return prev.map((t) =>
        t.id === activeId
          ? targetColId === OGGI_ID
            ? { ...t, columnId: "in-lavorazione", in_lavorazione_ora: true }
            : { ...t, columnId: targetColId, in_lavorazione_ora: false }
          : t
      );
    });
  };

  const restoreDraggedTicket = () => {
    const origin = dragOriginRef.current;
    dragOriginRef.current = null;

    if (!origin) return;

    setTickets((prev) =>
      prev.map((t) =>
        t.id === origin.id
          ? {
              ...t,
              columnId: origin.columnId,
              stato: origin.stato,
              in_lavorazione_ora: origin.in_lavorazione_ora,
            }
          : t
      )
    );
  };

  const handleDragCancel = () => {
    setActiveTicket(null);
    restoreDraggedTicket();
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    const origin = dragOriginRef.current;

    setActiveTicket(null);

    if (!over || !origin) {
      restoreDraggedTicket();
      return;
    }

    const activeId = String(active.id);
    const targetColId = resolveColumnId(String(over.id));

    // Drop non valido o nessun cambio colonna: ripristina l'origine
    if (!targetColId || targetColId === posizioneTicket(origin)) {
      restoreDraggedTicket();
      return;
    }

    const inOggi = targetColId === OGGI_ID;
    const colonnaFinale = inOggi ? "in-lavorazione" : targetColId;
    const newStatus = columnIdToStatus[colonnaFinale];

    if (!newStatus) {
      restoreDraggedTicket();
      return;
    }

    dragOriginRef.current = null;

    const updatePayload: Partial<Ticket> = {
      stato: newStatus,
      ultimo_ping: new Date().toISOString(),
      // Solo il riquadro "In lavorazione oggi" accende il flag.
      in_lavorazione_ora: inOggi,
      columnId: colonnaFinale,
    };

    const ok = await handleUpdateTicket(activeId, updatePayload);

    // Errore di salvataggio: torna allo stato originale
    if (!ok) {
      setTickets((prev) =>
        prev.map((t) =>
          t.id === activeId
            ? {
                ...t,
                columnId: origin.columnId,
                stato: origin.stato,
                in_lavorazione_ora: origin.in_lavorazione_ora,
              }
            : t
        )
      );
    }
  };

  const clientiList = useMemo(() => {
    return Array.from(
      new Set(tickets.map((t) => t.clienti?.nome).filter(Boolean) as string[])
    ).sort();
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    return tickets
      .filter((t) => {
        const search = searchQuery.toLowerCase();

        const matchesSearch =
          !searchQuery ||
          t.titolo.toLowerCase().includes(search) ||
          (t.n_tag || "").toLowerCase().includes(search);

        const matchesCliente =
          selectedCliente === "Tutti" || t.clienti?.nome === selectedCliente;

        const matchesSprint =
          selectedSprint === "Tutti" || t.sprint === selectedSprint;

        const matchesExpired =
          !filterOnlyExpired || getDaysDiff(t.ultimo_ping) >= 5;

        const matchesMe = !filterMe || t.assignee === currentUserId;

        return (
          matchesSearch &&
          matchesCliente &&
          matchesSprint &&
          matchesExpired &&
          matchesMe
        );
      })
      .sort((a, b) => {
        if (a.in_lavorazione_ora && !b.in_lavorazione_ora) return -1;
        if (!a.in_lavorazione_ora && b.in_lavorazione_ora) return 1;

        const priorityA = a.numero_priorita ?? Number.MAX_SAFE_INTEGER;
        const priorityB = b.numero_priorita ?? Number.MAX_SAFE_INTEGER;
        const tagA = extractTagNumber(a.n_tag);
        const tagB = extractTagNumber(b.n_tag);

        if (sortMode === "priorita") {
          if (priorityA !== priorityB) {
            return priorityA - priorityB;
          }

          return tagB - tagA;
        }

        if (tagA !== tagB) {
          return tagB - tagA;
        }

        return priorityA - priorityB;
      });
  }, [
    tickets,
    searchQuery,
    selectedCliente,
    selectedSprint,
    filterOnlyExpired,
    filterMe,
    currentUserId,
    sortMode,
  ]);

  const ticketsOggi = filteredTickets.filter(isInLavorazioneOggi);

  if (!isMounted) {
    return (
      <AppPage
        title="Sprint"
        subtitle="Caricamento della board…"
        icon={<LayoutDashboard size={22} />}
        maxWidth="full"
      >
        <AppCard className="flex min-h-[400px] items-center justify-center">
          <span className="animate-pulse text-sm font-black uppercase tracking-widest text-slate-300">
            Caricamento Board...
          </span>
        </AppCard>
      </AppPage>
    );
  }

  return (
    <AppPage
      title="Sprint"
      subtitle="Le schede si aggiornano da sole quando cambiano. Trascinale per cambiare stato."
      icon={<LayoutDashboard size={22} />}
      maxWidth="full"
      actions={
        <>
          <button
            type="button"
            aria-pressed={filterOnlyExpired}
            onClick={() => setFilterOnlyExpired(!filterOnlyExpired)}
            className={`ui-btn ui-btn-sm ${
              filterOnlyExpired ? "ui-btn-danger-solid" : "ui-btn-ghost"
            }`}
            title="Mostra solo i ticket con l'ultimo ping vecchio"
          >
            <Activity size={14} aria-hidden="true" />
            Da pingare
          </button>

          <button
            type="button"
            aria-pressed={filterMe}
            onClick={() => setFilterMe(!filterMe)}
            className={`ui-btn ui-btn-sm ${filterMe ? "ui-btn-ink" : "ui-btn-ghost"}`}
          >
            {filterMe ? <User size={14} aria-hidden="true" /> : <Users size={14} aria-hidden="true" />}
            {filterMe ? "Solo i miei" : "Tutti"}
          </button>

          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="ui-icon-btn"
            aria-label="Colonne visibili"
            title="Colonne visibili"
          >
            <Settings2 size={18} aria-hidden="true" />
          </button>
        </>
      }
    >
      <div className="ui-toolbar mb-5" role="toolbar" aria-label="Filtri della board">
        <label className="ui-pill-field">
          <Search size={15} className="text-[var(--ui-fg-2)]" aria-hidden="true" />
          <input
            type="search"
            placeholder="Titolo, TAG o cliente"
            aria-label="Cerca"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="!w-[240px]"
          />
        </label>

        <label className="ui-pill-field">
          <span>Cliente</span>
          <select
            value={selectedCliente}
            onChange={(e) => setSelectedCliente(e.target.value)}
          >
            <option value="Tutti">Tutti</option>
            {clientiList.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        <div className="ui-seg" role="group" aria-label="Elenco">
          {(["Sprint", "Backlog", "Tutti"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={selectedSprint === s}
              onClick={() => setSelectedSprint(s)}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="ui-seg" role="group" aria-label="Ordina per">
          <button
            type="button"
            aria-pressed={sortMode === "priorita"}
            onClick={() => setSortMode("priorita")}
          >
            Priorità
          </button>
          <button
            type="button"
            aria-pressed={sortMode === "n_tag"}
            onClick={() => setSortMode("n_tag")}
          >
            N° TAG
          </button>
        </div>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragCancel={handleDragCancel}
        onDragEnd={handleDragEnd}
      >
        <section className="ui-oggi mb-5" aria-label="In lavorazione oggi">
          <div className="ui-col-h">
            <span className="ui-dot" data-tone="work" aria-hidden="true" />
            <span className="name">In lavorazione oggi</span>
            <span className="ui-meta text-[11px] font-normal text-[var(--ui-fg-2)]">
              Trascina qui una scheda per metterla in lavorazione oggi
            </span>
            <span className="c">{ticketsOggi.length}</span>
          </div>
          <DroppableOggi>
            <SortableContext
              items={ticketsOggi.map((t) => t.id)}
              strategy={horizontalListSortingStrategy}
            >
              {ticketsOggi.map((t) => (
                <TicketCard
                  key={t.id}
                  ticket={t}
                  currentStyles={currentStyles}
                  setSelectedTicket={setSelectedTicket}
                  handleUpdateTicket={handleUpdateTicket}
                  setTickets={setTickets}
                />
              ))}
            </SortableContext>
            {ticketsOggi.length === 0 && (
              <p className="ui-wk-empty w-full">Nessun ticket in lavorazione oggi</p>
            )}
          </DroppableOggi>
        </section>

        <p className="ui-board-hint mb-3">Scorri in orizzontale per vedere le altre colonne. Con la tastiera: porta il focus sulla board e usa le frecce.</p>
        <div className="ui-board items-start pb-10" tabIndex={0} aria-label="Colonne della board Sprint">
          {allBoardColumns.map((col) => {
            if (visibleColumns[col.id] === false) return null;

            const columnTickets = filteredTickets.filter(
              (t) => t.columnId === col.id && !isInLavorazioneOggi(t)
            );

            return (
              <section
                key={col.id}
                aria-label={col.label}
                style={{ flexBasis: `${currentStyles.colWidth}px` }}
                className="ui-col ui-wk-col"
              >
                <span className="ui-col-eyebrow">{col.group}</span>
                <div className="ui-col-h">
                  <span className="ui-dot" data-tone={tonoColonna(col.id)} aria-hidden="true" />
                  <span className="name" title={col.label}>
                    {col.label}
                  </span>
                  <span className="c">{columnTickets.length}</span>
                </div>

                <DroppableColumn id={col.id}>
                  <SortableContext
                    items={columnTickets.map((t) => t.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {columnTickets.map((t) => (
                      <TicketCard
                        key={t.id}
                        ticket={t}
                        currentStyles={currentStyles}
                        setSelectedTicket={setSelectedTicket}
                        handleUpdateTicket={handleUpdateTicket}
                        setTickets={setTickets}
                      />
                    ))}
                  </SortableContext>
                  {columnTickets.length === 0 && (
                    <p className="ui-wk-empty">Nessun ticket</p>
                  )}
                </DroppableColumn>
              </section>
            );
          })}
        </div>

        <DragOverlay adjustScale>
          {activeTicket && (
            <div className="rotate-1">
              <TicketDragPreview
                ticket={activeTicket}
                currentStyles={currentStyles}
              />
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <TicketDetailModal
        selectedTicket={selectedTicket}
        setSelectedTicket={setSelectedTicket}
        handleUpdateTicket={handleUpdateTicket}
        formatDateShort={formatDateShort}
        ui={ui}
        cn={cn}
        handleToggleInLavorazione={(ticket) =>
          handleUpdateTicket(ticket.id, {
            in_lavorazione_ora: !ticket.in_lavorazione_ora,
          })
        }
        addLogNoteToDb={async (id, logs) => {
          await supabase.from("ticket").update({ storia_ticket: logs }).eq("id", id);
        }}
      />

      <Drawer
        open={showSettings}
        onClose={() => setShowSettings(false)}
        eyebrow="Board Sprint"
        title="Colonne visibili"
        width={420}
      >
        <p className="ui-meta m-0 text-[var(--ui-fg-2)]">
          La scelta viene salvata nel tuo profilo.
        </p>
        <div className="flex flex-col gap-2">
          {allBoardColumns.map((col) => {
            const visibile = visibleColumns[col.id] !== false;
            return (
              <button
                key={col.id}
                type="button"
                role="switch"
                aria-checked={visibile}
                className="ui-switch-row"
                onClick={() =>
                  saveKanbanColumns({
                    ...visibleColumns,
                    [col.id]: !visibile,
                  })
                }
              >
                <span className="ui-dot" data-tone={tonoColonna(col.id)} aria-hidden="true" />
                <span className="flex flex-col">
                  <span className="text-sm">{col.label}</span>
                  <span className="ui-meta text-[11px] text-[var(--ui-fg-2)]">{col.group}</span>
                </span>
                <span className="ui-switch" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </Drawer>
    </AppPage>
  );
}