"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import AppPage from '@/components/ui/AppPage';
import AppCard from '@/components/ui/AppCard';
import { ExternalLink } from 'lucide-react';
import { alertDialog, confirmDialog } from '@/lib/dialogs'
import { toast } from '@/lib/toast'

interface Change {
  id: string;
  change_id: string;
  tipo_change?:
    | "Regressione"
    | "Impattante"
    | "Richiesta dal Business"
    | "Non_impattante"
    | string;
  breve_descrizione?: string;
  applicativo?: string[];
  stato?: string;
  rilascio_in_produzione?: string;
  rilascio_in_collaudo?: string;
  data_collaudo?: string;
  ticket_analisi?: boolean;
  ticket_test?: boolean;
  ticket_rilascio?: boolean;
  note_hrm?: string;
  [key: string]: any;
}

const TIPO_CHANGE_OPTIONS = [
  "Regressione",
  "Impattante",
  "Richiesta dal Business",
  "Non_impattante",
] as const;

const APPLICATIVI_OPTIONS = [
  "APPECOM",
  "ECOM35",
  "EOL",
  "ESB",
  "IST35",
  "GCW",
  "Parafarmacia",
];

/** Apre la change in ServiceNow cercandola per numero (CHG…). */
const SERVICENOW_BASE = "https://esselunga.service-now.com";
function linkServiceNow(changeId: string) {
  const query = encodeURIComponent(`number=${changeId.trim()}`);
  return `${SERVICENOW_BASE}/change_request.do?sysparm_query=${query}`;
}

export default function ChangesDashboard() {
  const supabase = useMemo(() => createClient(), []);

  const [changes, setChanges] = useState<Change[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [filterStato, setFilterStato] = useState("");
  const [filterApp, setFilterApp] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterTipoChange, setFilterTipoChange] = useState("");

  const [filterAnalisi, setFilterAnalisi] = useState<boolean | null>(null);
  const [filterTest, setFilterTest] = useState<boolean | null>(null);
  const [filterRilascio, setFilterRilascio] = useState<boolean | null>(null);

  const [showColSettings, setShowColSettings] = useState(false);
  const [visibleCols, setVisibleCols] = useState({
    idApp: true,
    tipoChange: true,
    descrizione: true,
    info: true,
    stato: true,
    collaudo: true,
    produzione: true,
    ticket: true,
  });

  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [emailText, setEmailText] = useState("");

  const fetchChanges = async () => {
    const { data } = await supabase
      .from("changes")
      .select("*")
      .order("rilascio_in_produzione", { ascending: false });

    if (data) setChanges(data);
    setLoading(false);
  };

  useEffect(() => {
    fetchChanges();
  }, [supabase]);

  const filteredChanges = useMemo(() => {
    return changes.filter((chg) => {
      const matchesStato = filterStato === "" || chg.stato === filterStato;
      const matchesApp =
        filterApp === "" ||
        (Array.isArray(chg.applicativo) && chg.applicativo.includes(filterApp));
      const matchesSearch =
        searchTerm === "" ||
        chg.breve_descrizione?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        chg.change_id?.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesTipo =
        filterTipoChange === "" || (chg.tipo_change || "") === filterTipoChange;
      const matchesAnalisi = filterAnalisi === null || chg.ticket_analisi === filterAnalisi;
      const matchesTest = filterTest === null || chg.ticket_test === filterTest;
      const matchesRilascio = filterRilascio === null || chg.ticket_rilascio === filterRilascio;

      return (
        matchesStato &&
        matchesApp &&
        matchesSearch &&
        matchesTipo &&
        matchesAnalisi &&
        matchesTest &&
        matchesRilascio
      );
    });
  }, [
    changes,
    filterStato,
    filterApp,
    searchTerm,
    filterTipoChange,
    filterAnalisi,
    filterTest,
    filterRilascio,
  ]);

  const updateField = async (id: string, field: string, value: any) => {
    const { error } = await supabase.from("changes").update({ [field]: value }).eq("id", id);

    if (!error) {
      setChanges((prev) => prev.map((c) => (c.id === id ? { ...c, [field]: value } : c)));
    }
  };

  const toggleApplicativo = async (chg: Change, app: string) => {
    if (!app) return;

    const currentApps = Array.isArray(chg.applicativo) ? chg.applicativo : [];
    const newApps = currentApps.includes(app)
      ? currentApps.filter((a) => a !== app)
      : [...currentApps, app];

    await updateField(chg.id, "applicativo", newApps);
  };

  const generatePreview = () => {
    const selectedChanges = filteredChanges.filter((chg) => selectedIds.includes(chg.id));

    if (selectedChanges.length === 0) {
      void alertDialog("Seleziona almeno una riga tramite checkbox.");
      return;
    }

    const TYPE_ORDER = [
      "Regressione",
      "Impattante",
      "Richiesta dal Business",
      "Non_impattante",
    ] as const;

    const norm = (s?: string) => (s || "").trim();
    const fmtDate = (d?: string) => (d && String(d).trim() ? String(d).trim() : "");
    const fmtColl = (chg: Change) => `coll ${fmtDate(chg.rilascio_in_collaudo)}`;
    const fmtProd = (chg: Change) => `prod ${fmtDate(chg.rilascio_in_produzione)}`;

    const fmtDesc = (s?: string) => {
      const t = norm(s);
      if (!t) return "—";
      return t.replace(/\s+/g, " ");
    };

    const timeOrMax = (d?: string) => {
      const t = norm(d);
      if (!t) return Number.MAX_SAFE_INTEGER;
      const dt = new Date(t);
      const ms = dt.getTime();
      return Number.isNaN(ms) ? Number.MAX_SAFE_INTEGER : ms;
    };

    const expandRows = (chg: Change) => {
      const apps =
        Array.isArray(chg.applicativo) && chg.applicativo.length > 0
          ? chg.applicativo
          : ["N/D"];

      return apps.map((app) => ({
        tipo: norm(chg.tipo_change) || "Non_impattante",
        prodMs: timeOrMax(chg.rilascio_in_produzione),
        collMs: timeOrMax(chg.rilascio_in_collaudo),
        changeId: norm(chg.change_id),
        app: norm(app) || "N/D",
        line: `• ${norm(chg.change_id)} | ${norm(app) || "N/D"} | ${fmtColl(chg)} | ${fmtProd(
          chg
        )} | ${fmtDesc(chg.breve_descrizione)}`,
      }));
    };

    const rows = selectedChanges.flatMap(expandRows);
    const byType = new Map<string, typeof rows>();

    for (const r of rows) {
      if (!byType.has(r.tipo)) byType.set(r.tipo, []);
      byType.get(r.tipo)!.push(r);
    }

    const sections: string[] = [];

    const pushSection = (tipo: string, list: typeof rows) => {
      if (!list || list.length === 0) return;

      list.sort((a, b) => {
        const numA = parseInt(a.changeId.replace(/\D/g, "")) || 0;
        const numB = parseInt(b.changeId.replace(/\D/g, "")) || 0;

        if (numA !== numB) return numA - numB;
        return a.app.localeCompare(b.app, "it");
      });

      sections.push([tipo, ...list.map((x) => x.line)].join("\n"));
    };

    for (const t of TYPE_ORDER) {
      pushSection(t, byType.get(t) || []);
    }

    const extra = Array.from(byType.keys()).filter((t) => !TYPE_ORDER.includes(t as any));
    extra.sort((a, b) => a.localeCompare(b, "it"));
    for (const t of extra) pushSection(t, byType.get(t) || []);

    const header = `REPORT CHANGE SELEZIONATE - ${new Date().toLocaleDateString("it-IT")}`;
    setEmailText(`${header}\n\n${sections.join("\n\n")}`);
    setIsPreviewOpen(true);
  };

  const stats = useMemo(
    () => ({
      produzione: filteredChanges.filter((c) => c.stato === "In Produzione").length,
      collaudo: filteredChanges.filter((c) => c.stato === "In Collaudo").length,
      attesa: filteredChanges.filter((c) => c.stato === "In Attesa").length,
      regressione: filteredChanges.filter((c) => c.stato === "In Produzione + Regressione").length,
    }),
    [filteredChanges]
  );

  if (loading) {
    return (
      <AppPage title="Change">
        <p className="ui-meta" role="status">
          Caricamento delle change…
        </p>
      </AppPage>
    );
  }

  const filtriAttivi =
    searchTerm !== "" ||
    filterApp !== "" ||
    filterTipoChange !== "" ||
    filterStato !== "" ||
    filterAnalisi !== null ||
    filterTest !== null ||
    filterRilascio !== null;

  const azzeraFiltri = () => {
    setSearchTerm("");
    setFilterApp("");
    setFilterTipoChange("");
    setFilterStato("");
    setFilterAnalisi(null);
    setFilterTest(null);
    setFilterRilascio(null);
  };

  const STATI_RAPIDI: { chiave: keyof typeof stats; stato: string; etichetta: string; tono: string }[] = [
    { chiave: "attesa", stato: "In Attesa", etichetta: "In attesa", tono: "idle" },
    { chiave: "collaudo", stato: "In Collaudo", etichetta: "In collaudo", tono: "warn" },
    { chiave: "produzione", stato: "In Produzione", etichetta: "In produzione", tono: "ok" },
    { chiave: "regressione", stato: "In Produzione + Regressione", etichetta: "Regressione", tono: "danger" },
  ];

  const ETICHETTE_COLONNE: Record<keyof typeof visibleCols, string> = {
    idApp: "ID e applicativi",
    tipoChange: "Tipo change",
    descrizione: "Descrizione",
    info: "Info",
    stato: "Stato",
    collaudo: "Rilascio collaudo",
    produzione: "Rilascio produzione",
    ticket: "Ticket",
  };

  return (
    <AppPage
      title="Change"
      subtitle={`${filteredChanges.length} ${filteredChanges.length === 1 ? "risultato" : "risultati"} su ${changes.length}`}
      maxWidth="full"
      actions={
        <>
          <div className="relative">
            <button
              type="button"
              className={`ui-btn ui-btn-sm ${showColSettings ? "ui-btn-ink" : "ui-btn-ghost"}`}
              aria-expanded={showColSettings}
              onClick={() => setShowColSettings(!showColSettings)}
            >
              Colonne
            </button>

            {showColSettings && (
              <div className="ui-popover-menu absolute right-0 top-12 z-[110] w-60">
                <p className="ui-meta m-0 mb-2 text-[11px] uppercase tracking-wider text-[var(--ui-fg-2)]">
                  Colonne visibili
                </p>
                {(Object.keys(visibleCols) as (keyof typeof visibleCols)[]).map((col) => (
                  <label key={col} className="ui-cell-check w-full py-1.5 !normal-case !text-[13px] !tracking-normal">
                    <input
                      type="checkbox"
                      checked={visibleCols[col]}
                      onChange={() =>
                        setVisibleCols((prev) => ({
                          ...prev,
                          [col]: !prev[col],
                        }))
                      }
                    />
                    {ETICHETTE_COLONNE[col]}
                  </label>
                ))}
              </div>
            )}
          </div>

          <button type="button" className="ui-btn ui-btn-sm ui-btn-primary" onClick={generatePreview}>
            Anteprima email
            {selectedIds.length > 0 ? ` (${selectedIds.length})` : ""}
          </button>
        </>
      }
    >
      <div className="ui-toolbar mb-5" role="toolbar" aria-label="Filtri">
        <label className="ui-pill-field">
          <span>Cerca</span>
          <input
            type="search"
            placeholder="ID o descrizione"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </label>

        <label className="ui-pill-field">
          <span>App</span>
          <select value={filterApp} onChange={(e) => setFilterApp(e.target.value)}>
            <option value="">Tutte</option>
            {APPLICATIVI_OPTIONS.map((app) => (
              <option key={app} value={app}>
                {app}
              </option>
            ))}
          </select>
        </label>

        <label className="ui-pill-field">
          <span>Tipo</span>
          <select value={filterTipoChange} onChange={(e) => setFilterTipoChange(e.target.value)}>
            <option value="">Tutti</option>
            {TIPO_CHANGE_OPTIONS.map((t) => (
              <option key={t} value={t}>
                {t.replace("_", " ")}
              </option>
            ))}
          </select>
        </label>

        <div className="ui-seg" role="group" aria-label="Ticket aperti">
          {(
            [
              ["Analisi", filterAnalisi, setFilterAnalisi],
              ["Test", filterTest, setFilterTest],
              ["Rilascio", filterRilascio, setFilterRilascio],
            ] as const
          ).map(([etichetta, valore, imposta]) => (
            <button
              key={etichetta}
              type="button"
              aria-pressed={valore === true}
              onClick={() => imposta(valore === true ? null : true)}
            >
              {etichetta}
            </button>
          ))}
        </div>

        {filtriAttivi && (
          <button type="button" className="ui-link-arrow" onClick={azzeraFiltri}>
            Azzera filtri
          </button>
        )}
      </div>

      <div className="ui-chg-stati mb-5" role="group" aria-label="Filtra per stato">
        {STATI_RAPIDI.map(({ chiave, stato, etichetta, tono }) => {
          const attivo = filterStato === stato;
          return (
            <button
              key={chiave}
              type="button"
              aria-pressed={attivo}
              onClick={() => setFilterStato(attivo ? "" : stato)}
              className="ui-chg-stato"
            >
              <span className="ui-dot" data-tone={tono} aria-hidden="true" />
              <span>{etichetta}</span>
              <span className="num">{stats[chiave]}</span>
            </button>
          );
        })}
      </div>

      <AppCard padded={false} className="overflow-hidden">
        <div className="ui-table-wrap">
          <table className="ui-table ui-table-edit">
            <thead>
              <tr>
                <th className="w-10">
                  <span className="sr-only">Seleziona per l&apos;email</span>
                </th>
                {visibleCols.idApp && <th className="min-w-[200px]">ID e applicativi</th>}
                {visibleCols.tipoChange && <th className="min-w-[190px]">Tipo change</th>}
                {visibleCols.descrizione && <th className="min-w-[320px]">Descrizione</th>}
                {visibleCols.info && <th className="min-w-[200px]">Info</th>}
                {visibleCols.stato && <th className="min-w-[200px]">Stato</th>}
                {visibleCols.collaudo && <th>Rilascio collaudo</th>}
                {visibleCols.produzione && <th>Rilascio produzione</th>}
                {visibleCols.ticket && <th>Ticket</th>}
              </tr>
            </thead>

            <tbody>
              {filteredChanges.map((chg) => (
                <tr key={chg.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Includi ${chg.change_id} nell'email`}
                      checked={selectedIds.includes(chg.id)}
                      onChange={() =>
                        setSelectedIds((prev) =>
                          prev.includes(chg.id)
                            ? prev.filter((i) => i !== chg.id)
                            : [...prev, chg.id]
                        )
                      }
                      className="h-4 w-4 cursor-pointer accent-[var(--ui-link)]"
                    />
                  </td>

                  {visibleCols.idApp && (
                    <td>
                      <div className="flex flex-col gap-1.5">
                        <span className="ui-cell-tag">
                          <Link
                            href={`/changes/${chg.id}`}
                            className="ui-cell-tag-link"
                            title="Apri la change"
                          >
                            {chg.change_id || "Senza ID"}
                          </Link>
                          {chg.change_id && (
                            <a
                              href={linkServiceNow(chg.change_id)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ui-cell-sn"
                              title="Apri in ServiceNow"
                              aria-label={`Apri ${chg.change_id} in ServiceNow (nuova scheda)`}
                            >
                              <ExternalLink size={13} aria-hidden="true" />
                            </a>
                          )}
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          {chg.applicativo?.map((app) => (
                            <button
                              type="button"
                              key={app}
                              onClick={() => toggleApplicativo(chg, app)}
                              className="ui-chip-toggle"
                              aria-pressed="true"
                              title={`Togli ${app}`}
                            >
                              {app}
                            </button>
                          ))}
                          <select
                            value=""
                            onChange={(e) => toggleApplicativo(chg, e.target.value)}
                            className="ui-cell-select ui-chg-add"
                            aria-label="Aggiungi applicativo"
                            title="Aggiungi applicativo"
                          >
                            <option value="">+ App</option>
                            {APPLICATIVI_OPTIONS.map((opt) => (
                              <option key={opt} value={opt} disabled={chg.applicativo?.includes(opt)}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </td>
                  )}

                  {visibleCols.tipoChange && (
                    <td>
                      <select
                        value={chg.tipo_change || ""}
                        onChange={(e) => updateField(chg.id, "tipo_change", e.target.value)}
                        className="ui-cell-select ui-cell-pill"
                        aria-label="Tipo change"
                        data-tone={
                          chg.tipo_change === "Regressione"
                            ? "danger"
                            : chg.tipo_change === "Impattante"
                              ? "warn"
                              : chg.tipo_change === "Richiesta dal Business"
                                ? "work"
                                : "idle"
                        }
                      >
                        <option value="">—</option>
                        {TIPO_CHANGE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt.replace("_", " ")}
                          </option>
                        ))}
                      </select>
                    </td>
                  )}

                  {visibleCols.descrizione && (
                    <td>
                      <textarea
                        rows={1}
                        aria-label="Descrizione"
                        className="ui-cell-input w-full resize-none"
                        value={chg.breve_descrizione || ""}
                        onChange={(e) => updateField(chg.id, "breve_descrizione", e.target.value)}
                      />
                    </td>
                  )}

                  {visibleCols.info && (
                    <td>
                      <input
                        type="text"
                        aria-label="Note HRM"
                        value={chg.note_hrm || ""}
                        onChange={(e) => updateField(chg.id, "note_hrm", e.target.value)}
                        placeholder="Note HRM"
                        className="ui-cell-input w-full"
                      />
                    </td>
                  )}

                  {visibleCols.stato && (
                    <td>
                      <select
                        value={chg.stato || ""}
                        onChange={(e) => updateField(chg.id, "stato", e.target.value)}
                        className="ui-cell-select ui-cell-pill"
                        aria-label="Stato"
                        data-tone={
                          chg.stato === "In Produzione"
                            ? "ok"
                            : chg.stato === "In Collaudo"
                              ? "warn"
                              : chg.stato === "In Produzione + Regressione"
                                ? "danger"
                                : "idle"
                        }
                      >
                        {!chg.stato && <option value="">—</option>}
                        {chg.stato &&
                          !["In Attesa", "In Collaudo", "In Produzione", "In Produzione + Regressione"].includes(
                            chg.stato
                          ) && <option value={chg.stato}>{chg.stato}</option>}
                        <option value="In Attesa">In Attesa</option>
                        <option value="In Collaudo">In Collaudo</option>
                        <option value="In Produzione">In Produzione</option>
                        <option value="In Produzione + Regressione">In Produzione + Regressione</option>
                      </select>
                    </td>
                  )}

                  {visibleCols.collaudo && (
                    <td>
                      <input
                        type="date"
                        aria-label="Rilascio in collaudo"
                        value={chg.rilascio_in_collaudo || ""}
                        onChange={(e) => updateField(chg.id, "rilascio_in_collaudo", e.target.value)}
                        className="ui-cell-input ui-cell-date"
                      />
                    </td>
                  )}

                  {visibleCols.produzione && (
                    <td>
                      <input
                        type="date"
                        aria-label="Rilascio in produzione"
                        value={chg.rilascio_in_produzione || ""}
                        onChange={(e) => updateField(chg.id, "rilascio_in_produzione", e.target.value)}
                        className="ui-cell-input ui-cell-date"
                        data-ok={chg.rilascio_in_produzione ? "true" : undefined}
                      />
                    </td>
                  )}

                  {visibleCols.ticket && (
                    <td>
                      <div className="flex gap-1">
                        {["Analisi", "Test", "Rilascio"].map((label) => {
                          const field = `ticket_${label.toLowerCase()}`;
                          const active = Boolean(chg[field]);

                          return (
                            <button
                              type="button"
                              key={label}
                              title={`Ticket di ${label.toLowerCase()}: ${active ? "aperto" : "non aperto"}`}
                              aria-pressed={active}
                              onClick={() => updateField(chg.id, field, !active)}
                              className="ui-chip-toggle"
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          {filteredChanges.length === 0 && (
            <div className="ui-empty">Nessuna change trovata con i filtri selezionati.</div>
          )}
        </div>
      </AppCard>

      {isPreviewOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--ui-scrim)] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="anteprima-email-titolo"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsPreviewOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setIsPreviewOpen(false);
          }}
        >
          <div className="ui-modal max-h-[85vh] w-[min(720px,calc(100vw-32px))]">
            <h2 id="anteprima-email-titolo">Anteprima email</h2>
            <pre className="m-0 max-h-[55vh] overflow-y-auto whitespace-pre-wrap rounded-[var(--radius-md)] border border-[var(--ui-divider)] bg-[var(--ui-sunken)] p-4 font-mono text-[12px] leading-relaxed text-[var(--ui-fg)]">
              {emailText}
            </pre>
            <div className="ui-modal-actions">
              <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={() => setIsPreviewOpen(false)}>
                Chiudi
              </button>
              <button
                type="button"
                className="ui-btn ui-btn-sm ui-btn-primary"
                autoFocus
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(emailText);
                    toast("Copiato negli appunti.");
                  } catch {
                    toast("Copia non riuscita.", "error");
                  }
                }}
              >
                Copia negli appunti
              </button>
            </div>
          </div>
        </div>
      )}
    </AppPage>
  );
}
