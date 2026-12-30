"use client";

import React, { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { createClient } from "@/lib/supabase";
import Link from "next/link";
import {
  AppWindow,
  TriangleAlert,
  ChevronDown,
  ChevronUp,
  Repeat2,
  ClipboardList,
  FolderKanban,
  Zap,
} from "lucide-react";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import AppPage from "@/components/ui/AppPage";
import AppCard from "@/components/ui/AppCard";
import { useRealtimeTable } from "@/hooks/useRealtimeTable";
import { sendTicketChangeNotification } from "@/lib/ticket-notifications";
import {
  campiCambiati,
  flashElement,
  flashFields,
} from "@/lib/field-flash";

/** Campi delle schede che, se cambiano da un'altra parte, lampeggiano. */
const CAMPI_SCHEDA = [
  "titolo",
  "stato",
  "n_tag",
  "clienti",
  "ricorsivo",
  "progetto_separato",
  "applicativo",
  "percentuale_avanzamento",
  "note_importanti",
  "assignee",
  "in_lavorazione_ora",
  "numero_priorita",
  "sprint",
];

type Profile = {
  id: string;
  nome_completo: string | null;
};

type Ticket = {
  id: string;
  titolo?: string | null;
  applicativo?: string[] | null;
  sprint?: string | null;
  assignee?: string | null;
  numero_priorita?: number | null;
  in_lavorazione_ora?: boolean | null;
  stato?: string | null;
  note_importanti?: string | null;
  percentuale_avanzamento?: number | null;
  n_tag?: string | null;
  ricorsivo?: boolean | null;
  progetto_separato?: boolean | null;
  clienti?: { nome?: string | null } | null;
  profili?: { nome_completo?: string | null } | null;
  /** Da quale tabella arriva la scheda: attività (ticket) o incident. */
  _tipo?: "attivita" | "incident";
  [key: string]: any;
};

type AssigneeKey = string;
type SectionKey = "work" | "sprint" | "recurring";

const UNASSIGNED_KEY = "unassigned";
const RECURRING_POOL_ID = "recurring-pool";

/** Stato che, insieme al flag "in lavorazione ora", porta il ticket nella sezione in alto. */
const STATO_IN_LAVORAZIONE = "In lavorazione";

const isInLavorazioneOra = (t: { in_lavorazione_ora?: boolean | null; stato?: string | null }) =>
  Boolean(t.in_lavorazione_ora) &&
  String(t.stato ?? "").trim().toLowerCase() === STATO_IN_LAVORAZIONE.toLowerCase();

const WORK_ID = (assigneeKey: string) => `work:${assigneeKey}`;
const SPRINT_ID = (assigneeKey: string) => `sprint:${assigneeKey}`;

const parseDroppable = (droppableId: string) => {
  if (droppableId === RECURRING_POOL_ID) {
    return { section: "recurring" as const, key: UNASSIGNED_KEY };
  }

  const [section, key] = droppableId.split(":");
  return { section: section as "work" | "sprint", key: key || UNASSIGNED_KEY };
};

export default function TicketsDashboardByAssignee() {
  const supabase = useMemo(() => createClient(), []);

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);

  const [collapsedSprint, setCollapsedSprint] = useState<
    Record<string, boolean>
  >({});
  const [showRecurringSection, setShowRecurringSection] = useState(false);

  const [filterSprint, setFilterSprint] = useState<"Sprint" | "Opex">("Sprint");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCliente, setFilterCliente] = useState<string>("");
  const [filterStato, setFilterStato] = useState<string>("");

  const toggleSprintSection = (key: string) => {
    setCollapsedSprint((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const CLIENT_OPTIONS = useMemo(() => {
    const nomi = tickets
      .map((t) => t.clienti?.nome)
      .filter((nome): nome is string => !!nome);

    return Array.from(new Set(nomi)).sort((a, b) => a.localeCompare(b));
  }, [tickets]);

  // Per riconoscere cosa è cambiato tra una ricarica e l'altra.
  const ticketsRef = useRef<Ticket[]>([]);
  const sprintCaricatoRef = useRef<string | null>(null);
  // Allineato anche alle modifiche fatte qui (trascinamenti), così la
  // ricarica successiva non le scambia per modifiche arrivate da fuori.
  useEffect(() => {
    ticketsRef.current = tickets;
  }, [tickets]);

  const refreshTicketsOnly = useCallback(async () => {
    const selezione = `
          id,
          titolo,
          stato,
          applicativo,
          sprint,
          assignee,
          n_tag,
          in_lavorazione_ora,
          numero_priorita,
          note_importanti,
          ricorsivo,
          progetto_separato,
          percentuale_avanzamento,
          clienti:cliente_id ( nome ),
          profili:assignee ( nome_completo )
        `;

    const query = (tabella: "ticket" | "incident") =>
      supabase
        .from(tabella)
        .select(selezione)
        .eq("sprint", filterSprint)
        .not(
          "stato",
          "in",
          '("Completato","Completato - In attesa di chiusura TAG")',
        )
        .order("numero_priorita", { ascending: true });

    // Attività (ticket) e incident convivono nella stessa vista.
    const [ticketRes, incidentRes] = await Promise.all([
      query("ticket"),
      query("incident"),
    ]);

    if (ticketRes.error) {
      console.error("Errore caricamento ticket:", ticketRes.error);
      return;
    }

    const attivita = (ticketRes.data ?? []).map((t) => ({
      ...(t as Ticket),
      _tipo: "attivita" as const,
    }));

    // La tabella incident potrebbe non esistere ancora: in tal caso ignoriamo.
    const incident = incidentRes.error
      ? []
      : (incidentRes.data ?? []).map((t) => ({
          ...(t as Ticket),
          _tipo: "incident" as const,
        }));

    const tutti = [...attivita, ...incident].sort(
      (a, b) => (a.numero_priorita ?? 0) - (b.numero_priorita ?? 0),
    );

    const precedenti = ticketsRef.current;
    const stessoElenco =
      sprintCaricatoRef.current === filterSprint && precedenti.length > 0;

    ticketsRef.current = tutti as Ticket[];
    sprintCaricatoRef.current = filterSprint;
    setTickets(tutti as Ticket[]);

    // Flash verde sulle parti delle schede cambiate da un'altra parte.
    // Le modifiche fatte qui (trascinamenti) sono già nello stato: nessun flash.
    if (!stessoElenco || typeof window === "undefined") return;

    const perId = new Map(precedenti.map((t) => [t.id, t]));
    const daEvidenziare: { id: string; campi: string[]; nuovo: boolean }[] = [];

    for (const t of tutti) {
      const prima = perId.get(t.id);
      if (!prima) {
        daEvidenziare.push({ id: t.id, campi: [], nuovo: true });
        continue;
      }
      const campi = campiCambiati(prima, t, CAMPI_SCHEDA);
      if (campi.length) daEvidenziare.push({ id: t.id, campi, nuovo: false });
    }

    if (!daEvidenziare.length) return;

    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        for (const { id, campi, nuovo } of daEvidenziare) {
          const scheda = document.querySelector(
            `[data-flash-ticket="${CSS.escape(id)}"]`,
          );
          if (!scheda) continue;
          // Scheda nuova o spostata (assegnatario, sezione, ordine) o campo
          // senza un elemento proprio: lampeggia tutta la scheda.
          const mancanti = nuovo ? ["scheda"] : flashFields(campi, scheda);
          if (mancanti.length) flashElement(scheda);
        }
      }),
    );
  }, [supabase, filterSprint]);

  const fetchAll = useCallback(async () => {
    setLoading(true);

    const { data: pData, error: pErr } = await supabase
      .from("profili")
      .select("id, nome_completo")
      .order("nome_completo", { ascending: true });

    if (!pErr && pData) {
      setProfiles(pData as Profile[]);
    }

    await refreshTicketsOnly();
    setLoading(false);
  }, [supabase, refreshTicketsOnly]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Aggiornamenti in tempo reale. Più modifiche ravvicinate (es. il
  // riordino di una colonna aggiorna molti ticket) producono una sola
  // ricarica; durante un trascinamento la ricarica aspetta il rilascio,
  // così la scheda non salta sotto il mouse.
  const dragInCorsoRef = useRef(false);
  const ricaricaInSospesoRef = useRef(false);
  const timerRicaricaRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pianificaRicarica = useCallback(() => {
    if (dragInCorsoRef.current) {
      ricaricaInSospesoRef.current = true;
      return;
    }
    if (timerRicaricaRef.current) clearTimeout(timerRicaricaRef.current);
    timerRicaricaRef.current = setTimeout(() => {
      timerRicaricaRef.current = null;
      void refreshTicketsOnly();
    }, 300);
  }, [refreshTicketsOnly]);

  useEffect(
    () => () => {
      if (timerRicaricaRef.current) clearTimeout(timerRicaricaRef.current);
    },
    [],
  );

  useRealtimeTable({
    supabase,
    table: "ticket",
    onChange: pianificaRicarica,
    onReconnect: pianificaRicarica,
  });

  useRealtimeTable({
    supabase,
    table: "incident",
    onChange: pianificaRicarica,
    onReconnect: pianificaRicarica,
  });

  const filteredTickets = useMemo(() => {
    const s = searchTerm.trim().toLowerCase();

    return tickets.filter((t) => {
      const clienteNome = t.clienti?.nome || "";
      const titolo = (t.titolo || "").toLowerCase();
      const appArray = Array.isArray(t.applicativo) ? t.applicativo : [];
      const appString = appArray.join(", ").toLowerCase();

      const matchesSearch =
        s === "" ||
        titolo.includes(s) ||
        clienteNome.toLowerCase().includes(s) ||
        appString.includes(s) ||
        (t.n_tag || "").toLowerCase().includes(s);

      const matchesCliente =
        filterCliente === "" || clienteNome === filterCliente;
      const matchesStato =
        filterStato === "" || String(t.stato || "") === filterStato;

      return matchesSearch && matchesCliente && matchesStato;
    });
  }, [tickets, searchTerm, filterCliente, filterStato]);

  const recurringUnassignedTickets = useMemo(() => {
    return filteredTickets
      .filter((t) => t.ricorsivo && !t.assignee)
      .slice()
      .sort((a, b) => (a.numero_priorita ?? 0) - (b.numero_priorita ?? 0));
  }, [filteredTickets]);

  const assigneeColumns = useMemo(() => {
    const byAssignee = new Map<AssigneeKey, Ticket[]>();

    for (const t of filteredTickets.filter(
      (x) => !(x.ricorsivo && !x.assignee),
    )) {
      const k: AssigneeKey = t.assignee ? String(t.assignee) : UNASSIGNED_KEY;
      if (!byAssignee.has(k)) byAssignee.set(k, []);
      byAssignee.get(k)!.push(t);
    }

    const cols = profiles.map((p) => ({
      key: p.id as AssigneeKey,
      name: (p.nome_completo || "Senza Nome").trim(),
      items: byAssignee.get(p.id) || [],
    }));

    const unassignedItems = byAssignee.get(UNASSIGNED_KEY) || [];
    if (unassignedItems.length > 0) {
      cols.unshift({
        key: UNASSIGNED_KEY,
        name: "Senza Assegnatario",
        items: unassignedItems,
      });
    }

    const first = cols[0]?.key === UNASSIGNED_KEY ? cols[0] : null;
    const rest = (first ? cols.slice(1) : cols)
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name));

    return first ? [first, ...rest] : rest;
  }, [profiles, filteredTickets]);

  const getSortedList = (
    assigneeKey: AssigneeKey,
    section: "work" | "sprint",
  ) => {
    const assigneeId = assigneeKey === UNASSIGNED_KEY ? null : assigneeKey;

    const base = filteredTickets.filter((t) => {
      const sameAssignee = assigneeId ? t.assignee === assigneeId : !t.assignee;
      if (t.ricorsivo && !t.assignee) return false;
      return sameAssignee;
    });

    const isWorking = (t: Ticket) => isInLavorazioneOra(t);
    const list =
      section === "work"
        ? base.filter(isWorking)
        : base.filter((t) => !isWorking(t));

    return list
      .slice()
      .sort((a, b) => (a.numero_priorita ?? 0) - (b.numero_priorita ?? 0));
  };

  const renumber = (list: Ticket[], step = 10) =>
    list.map((t, idx) => ({
      ...t,
      numero_priorita: (idx + 1) * step,
    }));

  const ticketBelongsTo = (
    ticket: Ticket,
    assigneeKey: AssigneeKey,
    section: SectionKey,
  ) => {
    const assigneeId = assigneeKey === UNASSIGNED_KEY ? null : assigneeKey;
    const sameAssignee = assigneeId
      ? ticket.assignee === assigneeId
      : !ticket.assignee;
    const isWorking = isInLavorazioneOra(ticket);

    if (section === "recurring") {
      return sameAssignee && !!ticket.ricorsivo;
    }

    if (section === "work") {
      return sameAssignee && isWorking && !ticket.ricorsivo;
    }

    return sameAssignee && !isWorking && !ticket.ricorsivo;
  };

  const getKeyedList = (
    all: Ticket[],
    assigneeKey: AssigneeKey,
    section: SectionKey,
  ) => {
    return all
      .filter((t) => ticketBelongsTo(t, assigneeKey, section))
      .slice()
      .sort((a, b) => (a.numero_priorita ?? 0) - (b.numero_priorita ?? 0));
  };

  const replaceList = (
    all: Ticket[],
    assigneeKey: AssigneeKey,
    section: SectionKey,
    newList: Ticket[],
  ) => {
    const replacementMap = new Map(newList.map((t) => [t.id, t]));
    const newIds = new Set(newList.map((t) => t.id));

    return all.map((t) => {
      if (!ticketBelongsTo(t, assigneeKey, section)) return t;
      return replacementMap.get(t.id) ?? (newIds.has(t.id) ? t : t);
    });
  };

  const onDragStart = () => {
    dragInCorsoRef.current = true;
  };

  const onDragEnd = async (result: any) => {
    dragInCorsoRef.current = false;
    if (ricaricaInSospesoRef.current) {
      ricaricaInSospesoRef.current = false;
      pianificaRicarica();
    }

    const { destination, source, draggableId } = result;

    if (!destination) return;

    const samePlace =
      destination.droppableId === source.droppableId &&
      destination.index === source.index;

    if (samePlace) return;

    const src = parseDroppable(source.droppableId);
    const dst = parseDroppable(destination.droppableId);

    const moved = tickets.find((t) => t.id === draggableId);
    if (!moved) return;

    const dstAssigneeId = dst.key === UNASSIGNED_KEY ? null : dst.key;
    const dstInWork = dst.section === "work";

    const srcList = getKeyedList(tickets, src.key, src.section);
    const dstList = getKeyedList(tickets, dst.key, dst.section);

    const srcWithout = srcList.filter((t) => t.id !== draggableId);

    const movedUpdated: Ticket = {
      ...moved,
      assignee: dst.section === "recurring" ? null : dstAssigneeId,
      in_lavorazione_ora: dst.section === "recurring" ? false : dstInWork,
      sprint: filterSprint,
      ricorsivo: dst.section === "recurring" ? true : !!moved.ricorsivo,
      // Portato in "In lavorazione ora": serve anche lo stato "In lavorazione".
      stato:
        dst.section === "work" && !isInLavorazioneOra({ ...moved, in_lavorazione_ora: true })
          ? STATO_IN_LAVORAZIONE
          : moved.stato,
    };

    const dstWithout = dstList.filter((t) => t.id !== draggableId);
    const nextDst = [...dstWithout];
    nextDst.splice(destination.index, 0, movedUpdated);

    const renumberedDst = renumber(nextDst, 10);
    const renumberedSrc =
      src.key === dst.key && src.section === dst.section
        ? []
        : renumber(srcWithout, 10);

    const srcIds = new Set(srcList.map((t) => t.id));
    const dstIds = new Set(dstList.map((t) => t.id));
    const replacementMap = new Map<string, Ticket>();

    if (src.key === dst.key && src.section === dst.section) {
      renumberedDst.forEach((t) => replacementMap.set(t.id, t));
    } else {
      renumberedSrc.forEach((t) => replacementMap.set(t.id, t));
      renumberedDst.forEach((t) => replacementMap.set(t.id, t));
    }

    const nextAll = tickets.map((ticket) => {
      if (ticket.id === moved.id) {
        const replacedMoved = replacementMap.get(ticket.id);
        return replacedMoved ?? movedUpdated;
      }

      if (replacementMap.has(ticket.id)) {
        return replacementMap.get(ticket.id)!;
      }

      return ticket;
    });

    setTickets(nextAll);

    const ticketsToUpdate =
      src.key === dst.key && src.section === dst.section
        ? renumberedDst
        : [...renumberedSrc, ...renumberedDst];

    try {
      const updates = ticketsToUpdate.map((t) =>
        supabase
          // Ogni scheda viene aggiornata nella sua tabella d'origine.
          .from(t._tipo === "incident" ? "incident" : "ticket")
          .update({
            assignee: t.assignee ?? null,
            in_lavorazione_ora: t.in_lavorazione_ora ?? false,
            sprint: t.sprint ?? null,
            ricorsivo: t.ricorsivo ?? false,
            numero_priorita: t.numero_priorita ?? null,
            ...(t.id === moved.id && t.stato !== moved.stato
              ? { stato: t.stato ?? null }
              : {}),
          })
          .eq("id", t.id),
      );

      const results = await Promise.all(updates);
      const failed = results.find((r) => r.error);

      if (failed?.error) {
        console.error("Errore durante l'update:", failed.error);
        refreshTicketsOnly();
      } else {
        // Notifica realtime agli assegnatari del ticket spostato
        // (moved = stato pre-modifica, per riconoscere il vecchio assegnatario)
        const changedPatch: Record<string, any> = {};

        (["assignee", "in_lavorazione_ora", "sprint", "ricorsivo", "stato"] as const).forEach(
          (key) => {
            if (moved[key] !== movedUpdated[key]) {
              changedPatch[key] = movedUpdated[key];
            }
          }
        );

        if (Object.keys(changedPatch).length > 0) {
          void sendTicketChangeNotification(supabase, moved, changedPatch);
        }
      }
    } catch (err) {
      console.error("Errore inatteso durante l'update:", err);
      refreshTicketsOnly();
    }
  };
  const hasRecurring = recurringUnassignedTickets.length > 0;

  const STATO_OPTIONS = Array.from(
    new Set(tickets.map((t) => t.stato).filter((s): s is string => !!s)),
  ).sort((a, b) => a.localeCompare(b));

  const filtriAttivi =
    searchTerm.trim() !== "" || filterCliente !== "" || filterStato !== "";

  if (loading) {
    return (
      <AppPage
        title="Attività in lavorazione"
        subtitle="Caricamento delle attività…"
        icon={<AppWindow className="h-5 w-5" />}
      >
        <AppCard className="flex h-[300px] items-center justify-center">
          <p className="ui-meta m-0 text-[var(--ui-fg-2)]">
            Caricamento della bacheca…
          </p>
        </AppCard>
      </AppPage>
    );
  }

  return (
    <AppPage
      title="Attività in lavorazione"
      subtitle={`Ticket dello sprint “${filterSprint}”, per assegnatario`}
      icon={<AppWindow className="h-5 w-5" />}
      maxWidth="full"
    >
      <div className="ui-toolbar mb-5" role="toolbar" aria-label="Sprint e filtri">
        <div className="ui-seg" role="group" aria-label="Sprint">
          {(["Sprint", "Opex"] as const).map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={filterSprint === type}
              onClick={() => setFilterSprint(type)}
            >
              {type}
            </button>
          ))}
        </div>

        <label className="ui-pill-field">
          <span>Cerca</span>
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cliente, titolo, app, TAG"
          />
        </label>

        <label className="ui-pill-field">
          <span>Cliente</span>
          <select
            value={filterCliente}
            onChange={(e) => setFilterCliente(e.target.value)}
          >
            <option value="">Tutti</option>
            {CLIENT_OPTIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        <label className="ui-pill-field">
          <span>Stato</span>
          <select
            value={filterStato}
            onChange={(e) => setFilterStato(e.target.value)}
          >
            <option value="">Tutti</option>
            {STATO_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        {filtriAttivi && (
          <button
            type="button"
            className="ui-link-arrow"
            onClick={() => {
              setSearchTerm("");
              setFilterCliente("");
              setFilterStato("");
            }}
          >
            Azzera filtri
          </button>
        )}
      </div>

      <DragDropContext onDragStart={onDragStart} onDragEnd={onDragEnd}>
        <section className="mb-6" aria-label="Attività ricorsive">
          <button
            type="button"
            className="ui-wk-rec"
            aria-expanded={showRecurringSection}
            onClick={() => setShowRecurringSection((prev) => !prev)}
          >
            <span
              className="ui-dot"
              data-tone={hasRecurring ? "warn" : "ok"}
              aria-hidden="true"
            />
            <Repeat2 size={16} className="text-[var(--ui-fg-2)]" aria-hidden="true" />
            <span className="flex flex-col">
              <span className="ttl">Attività ricorsive</span>
              <span className="sub">
                {hasRecurring
                  ? "Ticket ricorsivi senza assegnatario: trascinali su una persona"
                  : "Tutte le attività ricorsive hanno un assegnatario"}
              </span>
            </span>
            <span className="c">{recurringUnassignedTickets.length}</span>
            {showRecurringSection ? (
              <ChevronUp size={16} aria-hidden="true" />
            ) : (
              <ChevronDown size={16} aria-hidden="true" />
            )}
          </button>

          {showRecurringSection && (
            <Droppable droppableId={RECURRING_POOL_ID} direction="horizontal">
              {(provided, snapshot) => (
                <div
                  ref={provided.innerRef}
                  {...provided.droppableProps}
                  className="ui-wk-drop row mt-3"
                  data-over={snapshot.isDraggingOver}
                >
                  {recurringUnassignedTickets.map((t, index) => (
                    <Draggable key={t.id} draggableId={t.id} index={index}>
                      {(p, s) => (
                        <div
                          ref={p.innerRef}
                          {...p.draggableProps}
                          {...p.dragHandleProps}
                        >
                          <TicketCard ticket={t} isDragging={s.isDragging} />
                        </div>
                      )}
                    </Draggable>
                  ))}

                  {provided.placeholder}

                  {recurringUnassignedTickets.length === 0 && (
                    <p className="ui-wk-empty w-full">
                      Nessuna attività ricorsiva senza assegnatario
                    </p>
                  )}
                </div>
              )}
            </Droppable>
          )}
        </section>

        <p className="ui-board-hint mb-3">
          Trascina le schede per cambiare assegnatario, priorità o passarle in
          lavorazione. Scorri in orizzontale per le altre persone.
        </p>

        <div
          className="ui-board items-start"
          tabIndex={0}
          aria-label="Colonne per assegnatario"
        >
          {assigneeColumns.map((col) => {
            const workTickets = getSortedList(col.key, "work");
            const sprintTickets = getSortedList(col.key, "sprint");
            const sprintAperto = Boolean(collapsedSprint[col.key]);
            const nome = nomeLeggibile(col.name);

            return (
              <section
                key={col.key}
                className="ui-col ui-wk-col"
                aria-label={nome}
              >
                <div className="ui-col-h">
                  <span className="ui-avatar ui-wk-avatar" aria-hidden="true">
                    {iniziali(nome)}
                  </span>
                  <span className="name" title={nome}>
                    {nome}
                  </span>
                  <span className="c" title="Ticket totali">
                    {workTickets.length + sprintTickets.length}
                  </span>
                </div>

                <div className="ui-wk-sec">
                  <span className="ui-dot" data-tone="work" aria-hidden="true" />
                  In lavorazione ora
                  <span className="c">{workTickets.length}</span>
                </div>

                <Droppable droppableId={WORK_ID(col.key)}>
                  {(provided, snapshot) => (
                    <div
                      {...provided.droppableProps}
                      ref={provided.innerRef}
                      className="ui-wk-drop"
                      data-over={snapshot.isDraggingOver}
                    >
                      {workTickets.map((t, index) => (
                        <Draggable key={t.id} draggableId={t.id} index={index}>
                          {(p, s) => (
                            <div
                              ref={p.innerRef}
                              {...p.draggableProps}
                              {...p.dragHandleProps}
                            >
                              <TicketCard ticket={t} isDragging={s.isDragging} />
                            </div>
                          )}
                        </Draggable>
                      ))}
                      {provided.placeholder}
                      {workTickets.length === 0 && !snapshot.isDraggingOver && (
                        <p className="ui-wk-empty">
                          Nessuna attività in corso
                        </p>
                      )}
                    </div>
                  )}
                </Droppable>

                <button
                  type="button"
                  className="ui-wk-sec"
                  aria-expanded={sprintAperto}
                  onClick={() => toggleSprintSection(col.key)}
                >
                  {sprintAperto ? (
                    <ChevronUp size={14} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={14} aria-hidden="true" />
                  )}
                  In {filterSprint}
                  <span className="c">{sprintTickets.length}</span>
                </button>

                {sprintAperto && (
                  <Droppable droppableId={SPRINT_ID(col.key)}>
                    {(provided, snapshot) => (
                      <div
                        {...provided.droppableProps}
                        ref={provided.innerRef}
                        className="ui-wk-drop"
                        data-over={snapshot.isDraggingOver}
                      >
                        {sprintTickets.map((t, index) => (
                          <Draggable key={t.id} draggableId={t.id} index={index}>
                            {(p, s) => (
                              <div
                                ref={p.innerRef}
                                {...p.draggableProps}
                                {...p.dragHandleProps}
                              >
                                <TicketCard ticket={t} isDragging={s.isDragging} />
                              </div>
                            )}
                          </Draggable>
                        ))}
                        {provided.placeholder}
                        {sprintTickets.length === 0 &&
                          !snapshot.isDraggingOver && (
                            <p className="ui-wk-empty">
                              Nessun ticket in {filterSprint}
                            </p>
                          )}
                      </div>
                    )}
                  </Droppable>
                )}
              </section>
            );
          })}
        </div>
      </DragDropContext>
    </AppPage>
  );
}

/** "ANDREEA MARIA DOBRE" → "Andreea Maria Dobre"; gli altri nomi restano come sono. */
function nomeLeggibile(nome: string) {
  if (!nome || nome !== nome.toUpperCase()) return nome;
  return nome
    .toLowerCase()
    .replace(/(^|[\s'’-])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase());
}

function iniziali(nome: string) {
  const parti = nome.trim().split(/\s+/).filter(Boolean);
  if (parti.length === 0) return "?";
  const prima = parti[0][0] ?? "";
  const ultima = parti.length > 1 ? parti[parti.length - 1][0] ?? "" : "";
  return (prima + ultima).toUpperCase();
}

function TicketCard({
  ticket,
  isDragging,
}: {
  ticket: Ticket;
  isDragging?: boolean;
}) {
  const app = Array.isArray(ticket.applicativo) ? ticket.applicativo : [];
  const perc =
    typeof ticket.percentuale_avanzamento === "number"
      ? Math.max(0, Math.min(100, ticket.percentuale_avanzamento))
      : null;
  const notaImportante = (ticket.note_importanti || "").trim();
  // Incident (tabella incident), progetto (ticket con "progetto separato")
  // oppure attività.
  const tipo: "incident" | "progetto" | "attivita" =
    ticket._tipo === "incident"
      ? "incident"
      : ticket.progetto_separato
        ? "progetto"
        : "attivita";

  const contenuto = (
    <>
      <span className="row">
        <span className="meta rounded" data-flash="n_tag">
          {ticket.n_tag || "Senza TAG"}
        </span>
        {tipo === "incident" ? (
          <span className="ui-chip" data-tone="danger" title="Incident" data-flash="progetto_separato">
            <Zap size={11} aria-hidden="true" />
            INC
          </span>
        ) : tipo === "progetto" ? (
          <span className="ui-chip" data-tone="honey" title="Progetto" data-flash="progetto_separato">
            <FolderKanban size={11} aria-hidden="true" />
            Progetto
          </span>
        ) : (
          <span className="ui-chip" title="Attività" data-flash="progetto_separato">
            <ClipboardList size={11} aria-hidden="true" />
            Attività
          </span>
        )}
      </span>

      <span className="t rounded" data-flash="titolo">
        {ticket.titolo || "Senza titolo"}
      </span>

      <span className="row">
        <span className="ui-chip" data-tone="link" data-flash="clienti">
          {ticket.clienti?.nome || "Cliente N/D"}
        </span>
        {ticket.ricorsivo && (
          <span className="ui-chip" data-flash="ricorsivo">
            <Repeat2 size={11} aria-hidden="true" />
            Ricorsivo
          </span>
        )}
        {ticket.stato && (
          <span className="ui-chip" data-flash="stato">
            {ticket.stato}
          </span>
        )}
      </span>

      {app.length > 0 && (
        <span className="row rounded" data-flash="applicativo">
          {app.map((a, idx) => (
            <span key={`${a}-${idx}`} className="ui-chip ui-chip-sm">
              <AppWindow size={11} aria-hidden="true" />
              {a}
            </span>
          ))}
        </span>
      )}

      {perc !== null && (
        <span
          className="ui-progress rounded"
          title="Avanzamento"
          data-flash="percentuale_avanzamento"
        >
          <span className="bar">
            <span style={{ width: `${perc}%` }} />
          </span>
          {perc}%
        </span>
      )}

      {notaImportante && (
        <span className="warn rounded" data-flash="note_importanti">
          <TriangleAlert size={13} aria-hidden="true" className="mt-0.5 shrink-0" />
          {notaImportante}
        </span>
      )}
    </>
  );

  if (isDragging) {
    return (
      <div className="ui-bcard" data-dragging="true" data-flash-ticket={ticket.id}>
        {contenuto}
      </div>
    );
  }

  return (
    <Link
      href={`/ticket/${ticket.id}`}
      className="ui-bcard"
      data-flash-ticket={ticket.id}
    >
      {contenuto}
    </Link>
  );
}
