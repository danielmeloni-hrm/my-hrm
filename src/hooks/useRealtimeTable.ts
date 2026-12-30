"use client";

import { useEffect, useRef } from "react";
import type {
  RealtimePostgresChangesPayload,
  SupabaseClient,
} from "@supabase/supabase-js";

type RealtimeEvent = "INSERT" | "UPDATE" | "DELETE" | "*";

type UseRealtimeTableOptions = {
  /** Client Supabase (browser) */
  supabase: SupabaseClient;
  /** Nome della tabella da osservare */
  table: string;
  /** Evento da osservare (default: tutti) */
  event?: RealtimeEvent;
  /** Filtro opzionale, es. `assignee=eq.${userId}` */
  filter?: string;
  /** Callback invocata a ogni cambiamento */
  onChange: (
    payload: RealtimePostgresChangesPayload<Record<string, any>>
  ) => void;
  /** Disabilita la subscription (default: attiva) */
  enabled?: boolean;
  /**
   * Chiamata quando il canale torna attivo dopo un'interruzione
   * (rete, PC in sospensione): utile per ricaricare i dati persi nel frattempo.
   */
  onReconnect?: () => void;
};

/**
 * Hook condiviso per le subscription Supabase Realtime.
 *
 * Gestisce creazione canale, cleanup e nome canale univoco.
 * La callback è tenuta in un ref: non serve memoizzarla e la
 * subscription non viene ricreata a ogni render.
 *
 * Esempio:
 * ```ts
 * useRealtimeTable({
 *   supabase,
 *   table: "ticket",
 *   onChange: () => refetch(),
 * });
 * ```
 */
export function useRealtimeTable({
  supabase,
  table,
  event = "*",
  filter,
  onChange,
  enabled = true,
  onReconnect,
}: UseRealtimeTableOptions) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onReconnectRef = useRef(onReconnect);
  onReconnectRef.current = onReconnect;

  useEffect(() => {
    if (!enabled) return;

    // Nome canale univoco per evitare collisioni tra pagine/istanze
    const channelName = `rt-${table}-${Math.random().toString(36).slice(2)}`;
    let attivo = false;
    let interrotto = false;

    const channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        { event, schema: "public", table, ...(filter ? { filter } : {}) },
        (payload: RealtimePostgresChangesPayload<Record<string, any>>) => {
          onChangeRef.current(payload);
        }
      )
      .subscribe((status: string, err?: Error) => {
        if (status === "SUBSCRIBED") {
          if (interrotto) onReconnectRef.current?.();
          attivo = true;
          interrotto = false;
          return;
        }

        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          if (!interrotto) {
            // Se succede subito (mai stato attivo) di solito la tabella non è
            // nella pubblicazione supabase_realtime o manca il permesso.
            console.warn(
              attivo
                ? `[realtime] ${table}: connessione interrotta, nuovo tentativo in corso`
                : `[realtime] ${table}: aggiornamenti in tempo reale non attivi (controlla che la tabella sia in supabase_realtime)`,
              status,
              err?.message ?? ""
            );
          }
          interrotto = true;
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, table, event, filter, enabled]);
}

export default useRealtimeTable;
