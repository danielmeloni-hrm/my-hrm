"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase";
import { MessageCircle, Minus, RotateCcw } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type Message = {
  role: "user" | "assistant";
  content: string;
};

type PendingAction = {
  action: {
    action: "update_ticket" | "close_ticket" | "add_ticket_note" | "create_ticket";
    ticketId: string | null;
    ticketLabel: string | null;
    summary: string;
    changes: { campo: string; valore: string }[];
  };
  signature: string;
};

const ACTION_LABELS: Record<string, string> = {
  update_ticket: "Aggiornamento ticket",
  close_ticket: "Chiusura ticket",
  add_ticket_note: "Nota su ticket",
  create_ticket: "Creazione ticket",
};

export default function AiChatWidget() {
  const supabase = createClient();

  const [open, setOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [executingAction, setExecutingAction] = useState(false);

  async function getToken() {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token;
  }

  async function sendMessage() {
    if (!input.trim() || loading) return;

    const userMessage = input.trim();
    const previousAction = pendingAction;

    setInput("");
    setLoading(true);

    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);

    try {
      const token = await getToken();

      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: userMessage,
          conversationId,
          pendingAction: previousAction,
        }),
      });

      const data = await res.json();

      if (data.conversationId) {
        setConversationId(data.conversationId);
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
              typeof data.answer === "string"
                ? data.answer
                : typeof data.details === "string"
                  ? data.details
                  : typeof data.error === "string"
                    ? data.error
                    : JSON.stringify(data.answer || data.details || data.error || data, null, 2),
        },
      ]);

      setPendingAction((data.pendingAction as PendingAction) ?? null);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Si è verificato un errore durante la richiesta.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function resolveAction(confirmed: boolean) {
    if (!pendingAction || executingAction) return;

    setExecutingAction(true);

    try {
      const token = await getToken();

      const res = await fetch("/api/ai/action", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ pendingAction, conversationId, confirmed }),
      });

      const data = await res.json();

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            data.answer ||
            data.error ||
            "Non sono riuscito a completare l'operazione.",
        },
      ]);

      setPendingAction(null);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Si è verificato un errore durante l'esecuzione dell'azione.",
        },
      ]);
    } finally {
      setExecutingAction(false);
    }
  }

  const nuovaConversazione = () => {
    setConversationId(null);
    setMessages([]);
    setInput("");
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="ui-assist"
        aria-label="Assistente"
        aria-expanded={open}
        aria-controls="assistente-panel"
      >
        <MessageCircle className="h-[22px] w-[22px]" strokeWidth={1.5} aria-hidden />
      </button>

      {open && (
        <section
          id="assistente-panel"
          className="ui-assist-panel"
          role="dialog"
          aria-labelledby="assistente-titolo"
        >
          <div className="flex items-center gap-3 border-b border-[var(--ui-divider)] px-5 py-4">
            <div className="min-w-0 flex-1">
              <h2 id="assistente-titolo" className="m-0 text-base font-semibold text-[var(--ui-display)]">
                Assistente
              </h2>
              <p className="ui-meta m-0">Ticket, clienti, documenti e attività</p>
            </div>

            <button
              type="button"
              onClick={nuovaConversazione}
              className="ui-icon-btn"
              aria-label="Nuova conversazione"
              title="Nuova conversazione"
            >
              <RotateCcw className="ui-icon" strokeWidth={1.5} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="ui-icon-btn"
              aria-label="Riduci l’assistente"
              title="Riduci l’assistente"
            >
              <Minus className="ui-icon" strokeWidth={1.5} aria-hidden />
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto bg-[var(--bg)] px-4 py-5" aria-live="polite">
            {messages.length === 0 && (
              <p className="m-0 rounded-[var(--radius-md)] border border-dashed border-[var(--ui-field-border)] bg-[var(--ui-card)] p-4 text-sm text-[var(--ui-fg-2)]">
                Chiedimi informazioni su ticket, clienti, documenti operativi e thread email.
                Rispondo solo con i dati che trovo.
              </p>
            )}

            {messages.map((msg, index) => (
              <div
                key={index}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-[var(--radius-md)] px-4 py-3 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-[var(--ui-ink-bg)] text-[var(--ui-ink-fg)]"
                      : "border border-[var(--border)] bg-[var(--ui-card)] text-[var(--ui-fg)]"
                  }`}
                >
                  {msg.role === "assistant" ? (
                    <div className="prose prose-sm max-w-none text-inherit prose-p:my-2 prose-ul:my-2 prose-li:my-1">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                    </div>
                  ) : (
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                  )}
                </div>
              </div>
            ))}

            {pendingAction && (
              <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--st-warn)] bg-[var(--ui-card)]">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--ui-divider)] px-4 py-2">
                  <span className="ui-label">
                    {ACTION_LABELS[pendingAction.action.action] ?? "Azione"}
                  </span>
                  <span className="ui-meta truncate">{pendingAction.action.ticketLabel}</span>
                </div>

                <div className="px-4 py-3">
                  <p className="mb-2 text-sm font-medium">{pendingAction.action.summary}</p>

                  <dl className="m-0 space-y-1">
                    {pendingAction.action.changes.map((change, index) => (
                      <div
                        key={`${change.campo}-${index}`}
                        className="flex items-start justify-between gap-2 rounded-[var(--radius-md)] bg-[var(--bg)] px-3 py-1.5 text-[12px]"
                      >
                        <dt className="font-mono text-[var(--ui-fg-2)]">{change.campo}</dt>
                        <dd className="m-0 text-right font-medium">{change.valore}</dd>
                      </div>
                    ))}
                  </dl>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => resolveAction(false)}
                      disabled={executingAction}
                      className="ui-btn ui-btn-ghost ui-btn-sm"
                    >
                      Annulla
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveAction(true)}
                      disabled={executingAction}
                      className="ui-btn ui-btn-ink ui-btn-sm"
                    >
                      {executingAction ? "Eseguo…" : "Conferma"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {loading && (
              <p className="ui-meta m-0" role="status">
                Sto analizzando i dati…
              </p>
            )}
          </div>

          <form
            className="border-t border-[var(--ui-divider)] p-4"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <label htmlFor="assistente-input" className="sr-only">
              Domanda per l’assistente
            </label>
            <div className="flex items-end gap-2">
              <textarea
                id="assistente-input"
                className="max-h-24 min-h-[44px] flex-1 resize-none rounded-[22px] border border-[var(--ui-field-border)] bg-[var(--bg)] px-4 py-3 text-sm text-[var(--ui-fg)]"
                placeholder="Scrivi una domanda…"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
              />

              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="ui-btn ui-btn-ink"
              >
                Invia
              </button>
            </div>
          </form>
        </section>
      )}
    </>
  );
}
