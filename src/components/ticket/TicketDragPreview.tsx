"use client";

import React from "react";
import { TriangleAlert } from "lucide-react";
import type { Ticket } from "./TicketCard";
import { formatDateShort, testoApplicativo, tonoPing } from "./TicketCard";

type TicketDragPreviewProps = {
  ticket: Ticket;
  currentStyles: { padding: string; title: string };
};

/** Copia della scheda mostrata sotto il puntatore durante il trascinamento. */
export default function TicketDragPreview({ ticket, currentStyles }: TicketDragPreviewProps) {
  const perc = Math.max(0, Math.min(100, ticket.percentuale_avanzamento || 0));
  const app = testoApplicativo(ticket.applicativo);
  const nota = (ticket.note_importanti || "").trim();

  return (
    <div
      className="ui-bcard ui-kcard w-[300px] cursor-grabbing"
      data-dragging="true"
      data-attivo={ticket.in_lavorazione_ora ? "true" : undefined}
    >
      <div className="row">
        <span className="ui-chip" data-tone="link">
          {ticket.clienti?.nome || "Cliente N/D"}
        </span>
        {app && <span className="ui-chip ui-chip-sm">{app}</span>}
      </div>

      <span className={`t ${currentStyles.title}`}>{ticket.titolo}</span>
      <span className="meta">{ticket.n_tag || "Senza TAG"}</span>

      {nota && (
        <span className="ui-kc-note" data-piena="true">
          <TriangleAlert size={13} aria-hidden="true" className="shrink-0" />
          <span className="truncate">{nota}</span>
        </span>
      )}

      <div className="ui-kc-foot">
        <span className="ui-kc-ping">
          <span className="ui-dot" data-tone={tonoPing(ticket.ultimo_ping)} aria-hidden="true" />
          {ticket.ultimo_ping ? `Ping ${formatDateShort(ticket.ultimo_ping)}` : "Mai pingato"}
        </span>
        <span className="ml-auto">{perc}%</span>
      </div>

      <div className="ui-kc-bar" aria-hidden="true">
        <span style={{ width: `${perc}%` }} />
      </div>
    </div>
  );
}
