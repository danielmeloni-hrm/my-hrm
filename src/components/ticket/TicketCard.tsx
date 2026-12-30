"use client";

import React, { useEffect, useRef } from "react";
import {
  ChevronRight,
  Circle,
  GripVertical,
  PlayCircle,
  TriangleAlert,
} from "lucide-react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { campiCambiati, flashFieldsDopoRender } from "@/lib/field-flash";

// --- TIPI ---
export type Cliente = { nome: string; id: string };
export type Profilo = { id: string; nome?: string; nome_completo?: string; avatar_url?: string };

export type Ticket = {
  id: string;
  titolo: string;
  stato: string;
  n_tag?: string | null;
  numero_priorita?: number | null;
  percentuale_avanzamento?: number | null;
  applicativo?: string[] | string | null;
  note_importanti?: string | null;
  in_lavorazione_ora?: boolean;
  ultimo_ping?: string | null;
  sprint?: string | null;
  assignee?: string | null;
  storia_ticket?: string[] | null;
  clienti?: {
    id: string;
    nome: string;
  } | null;
  profili?: {
    id: string;
    nome?: string | null;
    nome_completo?: string | null;
    avatar_url?: string | null;
  } | null;
  columnId: string;
};

type TicketCardProps = {
  ticket: Ticket;
  currentStyles: { padding: string; title: string };
  setSelectedTicket: React.Dispatch<React.SetStateAction<Ticket | null>>;
  handleUpdateTicket: (id: string, patch: Partial<Ticket>) => void;
  setTickets: React.Dispatch<React.SetStateAction<Ticket[]>>;
};

/** Campi che, cambiati da un'altra parte, fanno lampeggiare la scheda. */
const CAMPI_FLASH = [
  "titolo",
  "n_tag",
  "applicativo",
  "percentuale_avanzamento",
  "note_importanti",
  "in_lavorazione_ora",
  "ultimo_ping",
  "clienti",
];

// --- UTILS ---
export function formatDateShort(date?: string | null) {
  if (!date) return "Mai";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "N/D";
  return d.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" });
}

function getDaysDiff(date?: string | null) {
  if (!date) return 999;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return 999;
  return Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
}

/** Tono del pallino dell'ultimo ping: verde, giallo da 5 giorni, rosso da 10. */
export function tonoPing(date?: string | null): "ok" | "warn" | "danger" {
  const diff = getDaysDiff(date);
  if (diff >= 10) return "danger";
  if (diff >= 5) return "warn";
  return "ok";
}

/**
 * L'applicativo è una lista nel database (text[]): il testo del campo
 * "GA4, BQ" diventa ["GA4", "BQ"]; vuoto diventa null.
 */
export function listaApplicativi(testo: string): string[] | null {
  const lista = testo
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  return lista.length ? lista : null;
}

export function testoApplicativo(applicativo: Ticket["applicativo"]) {
  return Array.isArray(applicativo) ? applicativo.join(", ") : applicativo || "";
}

// --- COMPONENTE PRINCIPALE ---
export default function TicketCard({
  ticket,
  currentStyles,
  setSelectedTicket,
  handleUpdateTicket,
  setTickets,
}: TicketCardProps) {
  // Versione precedente del ticket e modifica in corso qui: servono a
  // distinguere i cambi arrivati da fuori (flash verde) dai propri.
  const prevTicketRef = useRef<Ticket>(ticket);
  const isEditing = useRef(false);
  const cardRef = useRef<HTMLDivElement | null>(null);

  // Valore del campo all'ingresso: se all'uscita è uguale non si salva.
  const valoreIniziale = useRef<string>("");

  const handleFocus = (e?: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    isEditing.current = true;
    valoreIniziale.current = e?.currentTarget.value ?? "";
  };

  const handleBlur = (id: string, patch: Partial<Ticket>, valoreUscita?: string) => {
    isEditing.current = false;
    prevTicketRef.current = { ...ticket, ...patch };
    if (valoreUscita !== undefined && valoreUscita === valoreIniziale.current) return;
    handleUpdateTicket(id, patch);
  };

  const aggiornaLocale = (patch: Partial<Ticket>) =>
    setTickets((prev) => prev.map((t) => (t.id === ticket.id ? { ...t, ...patch } : t)));

  useEffect(() => {
    const prev = prevTicketRef.current;
    prevTicketRef.current = ticket;

    if (isEditing.current || prev.id !== ticket.id) return;

    const cambiati = campiCambiati(
      prev as unknown as Record<string, unknown>,
      ticket as unknown as Record<string, unknown>,
      CAMPI_FLASH
    );
    if (cambiati.length) {
      flashFieldsDopoRender(cambiati, () => cardRef.current);
    }
  }, [ticket]);

  // DND-KIT
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({
      id: ticket.id,
      data: { type: "ticket", ticket },
    });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition: transition || undefined,
    opacity: isDragging ? 0.35 : 1,
    zIndex: isDragging ? 999 : undefined,
  };

  const perc = Math.max(0, Math.min(100, ticket.percentuale_avanzamento || 0));
  const notaImportante = (ticket.note_importanti || "").trim();
  const ping = tonoPing(ticket.ultimo_ping);

  // Distingue il clic dal trascinamento (dopo un drag non si apre il dettaglio).
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  // Gli input non devono avviare il drag né aprire il dettaglio.
  const fermaEventi = {
    onClick: (e: React.MouseEvent) => e.stopPropagation(),
    onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
    onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
  };

  return (
    <div
      ref={(node) => {
        setNodeRef(node);
        cardRef.current = node;
      }}
      style={style}
      {...attributes}
      {...listeners}
      data-flash-ticket={ticket.id}
      data-attivo={ticket.in_lavorazione_ora ? "true" : undefined}
      onPointerDown={(e) => {
        pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
        listeners?.onPointerDown?.(e);
      }}
      onClick={(e) => {
        const down = pointerDownPosRef.current;
        if (down && (Math.abs(e.clientX - down.x) > 5 || Math.abs(e.clientY - down.y) > 5)) {
          return;
        }
        setSelectedTicket({ ...ticket });
      }}
      className="ui-bcard ui-kcard"
    >
      {/* Cliente, applicativo, comandi */}
      <div className="row">
        <span className="ui-chip" data-tone="link" data-flash="clienti" title={ticket.clienti?.nome || ""}>
          {ticket.clienti?.nome || "Cliente N/D"}
        </span>

        <input
          {...fermaEventi}
          onFocus={handleFocus}
          className="ui-kc-input ui-kc-app"
          data-flash="applicativo"
          aria-label="Applicativo"
          value={testoApplicativo(ticket.applicativo)}
          placeholder="App"
          onBlur={(e) =>
            handleBlur(
              ticket.id,
              { applicativo: listaApplicativi(e.target.value) },
              e.target.value
            )
          }
          onChange={(e) => aggiornaLocale({ applicativo: e.target.value })}
        />

        <span className="ml-auto flex items-center gap-0.5">
          <span className="ui-kc-icon ui-kc-grip" title="Trascina per spostare" aria-hidden="true">
            <GripVertical size={14} />
          </span>
          <button
            type="button"
            {...fermaEventi}
            onClick={(e) => {
              e.stopPropagation();
              handleUpdateTicket(ticket.id, { in_lavorazione_ora: !ticket.in_lavorazione_ora });
            }}
            className="ui-kc-icon ui-kc-play"
            aria-pressed={Boolean(ticket.in_lavorazione_ora)}
            data-flash="in_lavorazione_ora"
            title={ticket.in_lavorazione_ora ? "In lavorazione ora: clic per fermare" : "Segna in lavorazione ora"}
          >
            {ticket.in_lavorazione_ora ? <PlayCircle size={17} /> : <Circle size={17} />}
          </button>
        </span>
      </div>

      {/* Titolo e TAG */}
      <textarea
        {...fermaEventi}
        onFocus={handleFocus}
        rows={2}
        className={`ui-kc-input ui-kc-title ${currentStyles.title}`}
        data-flash="titolo"
        aria-label="Titolo"
        value={ticket.titolo}
        onBlur={(e) => handleBlur(ticket.id, { titolo: e.target.value }, e.target.value)}
        onChange={(e) => aggiornaLocale({ titolo: e.target.value })}
      />

      <input
        {...fermaEventi}
        onFocus={handleFocus}
        className="ui-kc-input ui-kc-tag"
        data-flash="n_tag"
        aria-label="TAG"
        value={ticket.n_tag || ""}
        placeholder="TAG"
        onBlur={(e) => handleBlur(ticket.id, { n_tag: e.target.value }, e.target.value)}
        onChange={(e) => aggiornaLocale({ n_tag: e.target.value })}
      />

      {/* Nota importante */}
      <label
        className="ui-kc-note"
        data-piena={notaImportante ? "true" : undefined}
        data-flash="note_importanti"
        {...fermaEventi}
      >
        <TriangleAlert size={13} aria-hidden="true" className="shrink-0" />
        <input
          onFocus={handleFocus}
          className="ui-kc-input"
          aria-label="Nota importante"
          value={ticket.note_importanti || ""}
          placeholder="Nota importante"
          onBlur={(e) => handleBlur(ticket.id, { note_importanti: e.target.value }, e.target.value)}
          onChange={(e) => aggiornaLocale({ note_importanti: e.target.value })}
        />
      </label>

      {/* Ultimo ping, avanzamento, dettaglio */}
      <div className="ui-kc-foot">
        <span
          className="ui-kc-ping"
          data-flash="ultimo_ping"
          title={ticket.ultimo_ping ? "Ultimo ping" : "Mai pingato"}
        >
          <span className="ui-dot" data-tone={ping} aria-hidden="true" />
          {ticket.ultimo_ping ? `Ping ${formatDateShort(ticket.ultimo_ping)}` : "Mai pingato"}
        </span>

        <label className="ui-kc-perc" data-flash="percentuale_avanzamento" {...fermaEventi}>
          <input
            onFocus={handleFocus}
            type="number"
            min="0"
            max="100"
            step="5"
            aria-label="Avanzamento in percentuale"
            className="ui-kc-input"
            value={ticket.percentuale_avanzamento || 0}
            onBlur={(e) =>
              handleBlur(
                ticket.id,
                {
                  percentuale_avanzamento: Math.max(0, Math.min(100, parseInt(e.target.value) || 0)),
                },
                e.target.value
              )
            }
            onChange={(e) => aggiornaLocale({ percentuale_avanzamento: parseInt(e.target.value) || 0 })}
          />
          %
        </label>

        <button
          type="button"
          {...fermaEventi}
          onClick={(e) => {
            e.stopPropagation();
            setSelectedTicket({ ...ticket });
          }}
          className="ui-kc-icon ui-kc-open"
          aria-label={`Apri il dettaglio di ${ticket.titolo || "questo ticket"}`}
          title="Apri il dettaglio"
        >
          <ChevronRight size={15} />
        </button>
      </div>

      {/* Barra di avanzamento */}
      <div className="ui-kc-bar" aria-hidden="true">
        <span style={{ width: `${perc}%` }} />
      </div>
    </div>
  );
}
