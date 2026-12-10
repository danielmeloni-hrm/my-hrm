"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AtSign, BellRing, PencilLine, X } from "lucide-react";
import { createClient } from "@/lib/supabase";
import {
  subscribeTicketNotifications,
  subscribeNotePings,
  type TicketChangeNotification,
  type NotePingNotification,
} from "@/lib/ticket-notifications";

type Toast =
  | ({ kind: "change"; key: string } & TicketChangeNotification)
  | ({ kind: "ping"; key: string } & NotePingNotification);

const AUTO_DISMISS_MS = 10000;
const MAX_VISIBLE_TOASTS = 4;

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Popup realtime a destra.
 *
 * - Blu: un collega ha modificato un ticket assegnato all'utente
 *   (o glielo ha tolto/assegnato). Click → apre il ticket.
 * - Giallo: un collega ha menzionato l'utente con @ in una nota.
 *   Click → apre direttamente la nota nel Note Board.
 *
 * Montato una sola volta nel layout (app), attivo su tutte le pagine.
 */
export default function TicketChangeToaster() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  // Recupera l'utente autenticato (lato client, sessione Supabase)
  useEffect(() => {
    let mounted = true;

    supabase.auth.getUser().then(({ data, error }) => {
      if (!mounted) return;
      if (error || !data.user) {
        setUserId(null);
        return;
      }
      setUserId(data.user.id);
    });

    return () => {
      mounted = false;
    };
  }, [supabase]);

  const pushToast = (toast: Toast) => {
    setToasts((prev) => [...prev.slice(-(MAX_VISIBLE_TOASTS - 1)), toast]);

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.key !== toast.key));
    }, AUTO_DISMISS_MS);
  };

  const makeKey = (id: string) =>
    `${id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  // Modifiche ticket (popup blu)
  useEffect(() => {
    if (!userId) return;

    const unsubscribe = subscribeTicketNotifications(supabase, (payload) => {
      if (!payload) return;
      if (!payload.recipients?.includes(userId)) return;
      if (payload.authorId === userId) return;

      pushToast({ ...payload, kind: "change", key: makeKey(payload.ticketId) });
    });

    return unsubscribe;
  }, [supabase, userId]);

  // Ping da menzione @ nelle note (popup giallo)
  useEffect(() => {
    if (!userId) return;

    const unsubscribe = subscribeNotePings(supabase, (payload) => {
      if (!payload) return;
      if (payload.targetUserId !== userId) return;
      if (payload.authorId === userId) return;

      pushToast({ ...payload, kind: "ping", key: makeKey(payload.noteId) });
    });

    return unsubscribe;
  }, [supabase, userId]);

  const dismiss = (key: string) => {
    setToasts((prev) => prev.filter((t) => t.key !== key));
  };

  const openToast = (toast: Toast) => {
    dismiss(toast.key);

    if (toast.kind === "ping") {
      // Apre direttamente la nota: evento custom per il Note Board già
      // montato + navigazione con query param per gli altri casi
      window.dispatchEvent(
        new CustomEvent("myhrm:open-note", {
          detail: { noteId: toast.noteId },
        })
      );
      router.push(`/note_board?note=${toast.noteId}`);
      return;
    }

    router.push(`/ticket/${toast.ticketId}`);
  };

  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed right-4 top-4 z-[200] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-3"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const isPing = toast.kind === "ping";

        const accentClasses = isPing
          ? "border-l-[var(--st-warn)]"
          : "border-l-[var(--ui-link)]";

        return (
          <div
            key={toast.key}
            role="button"
            tabIndex={0}
            onClick={() => openToast(toast)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openToast(toast);
              }
            }}
            className={`animate-app-fade-in pointer-events-auto cursor-pointer overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] border-l-4 bg-[var(--ui-card)] text-[var(--ui-fg)] shadow-[var(--shadow-lg)] transition-shadow ${accentClasses}`}
            title={isPing ? "Apri la nota" : "Apri il ticket"}
          >
            <div className="flex items-start gap-3 p-4">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  isPing
                    ? "bg-[color-mix(in_srgb,var(--st-warn)_16%,transparent)] text-[var(--ui-fg)]"
                    : "bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] text-[var(--ui-link)]"
                }`}
              >
                {isPing ? <AtSign size={16} /> : <BellRing size={16} />}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className="truncate font-mono text-[12px] uppercase tracking-[0.1em] text-[var(--ui-display)]"
                    title={
                      toast.kind === "ping"
                        ? toast.noteTitle || undefined
                        : toast.ticketTitle || undefined
                    }
                  >
                    {toast.kind === "ping"
                      ? `Ping • ${toast.noteTitle || "Nota"}`
                      : toast.ticketTag ||
                        toast.ticketTitle ||
                        `Ticket ${toast.ticketId}`}
                  </span>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      dismiss(toast.key);
                    }}
                    className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-[var(--ui-fg-2)] transition-colors hover:bg-[var(--ui-sunken)]"
                    aria-label="Chiudi notifica"
                  >
                    <X size={14} />
                  </button>
                </div>

                {toast.kind === "ping" ? (
                  <p className="mt-1.5 text-sm text-[var(--ui-fg)]">
                    Ti ha menzionato in una nota. Apri la notifica per leggerla.
                  </p>
                ) : (
                  <div className="mt-1.5 space-y-1">
                    {toast.changes.map((change, i) => (
                      <div
                        key={i}
                        className="flex items-start gap-1.5 text-sm text-[var(--ui-fg)]"
                      >
                        <PencilLine
                          size={11}
                          className="mt-1 shrink-0 text-[var(--ui-fg-2)]"
                          aria-hidden
                        />
                        <span className="break-words">{change}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div
                  className={`mt-2 flex items-center justify-between border-t pt-2 ${
                    "border-[var(--ui-divider)]"
                  }`}
                >
                  <span className="ui-meta">
                    {isPing ? "Ping di" : "Modificato da"}{" "}
                    <span
                      className="text-[var(--ui-fg)]"
                    >
                      {toast.authorName}
                    </span>
                  </span>
                  <span className="ui-meta">
                    {formatTime(toast.at)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
