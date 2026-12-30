"use client";

import PageHeader from "@/components/ui/PageHeader";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase";
import {
  createClienteMatcher,
  type ClienteAnagrafica,
} from "@/lib/clienti-match";
import { DndContext, closestCenter, DragEndEvent } from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  arrayMove,
  rectSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { alertDialog, confirmDialog } from '@/lib/dialogs'
import { toast } from '@/lib/toast'

type ChartType = "bar" | "horizontal_bar" | "line" | "pie";
type DatePreset =
  | "currentWeek"
  | "lastWeek"
  | "last15"
  | "last30"
  | "currentMonth"
  | "lastMonth"
  | "last90";

const DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: "currentWeek", label: "Settimana in corso" },
  { value: "lastWeek", label: "Ultima settimana" },
  { value: "last15", label: "Ultimi 15 Giorni" },
  { value: "last30", label: "Ultimi 30 giorni" },
  { value: "currentMonth", label: "Mese in corso" },
  { value: "lastMonth", label: "Ultimo mese" },
  { value: "last90", label: "Ultimi 90 giorni" },
];
// Periodo applicato all'apertura della pagina e dal pulsante Reset
const DEFAULT_DATE_PRESET: DatePreset = "last30";

type FilterToOmit = "risorsa" | "cliente" | "tipo" | "tag" | null;

type TimesheetEvent = {
  id_attivita: string;
  id_evento: string | null;
  titolo: string | null;
  cliente: string | null;
  id_cliente: string | null;
  tipo_attivita: string | null;
  attivita: string | null;
  attivita_json: string[] | null;
  data_inizio: string | null;
  durata_minuti: number | null;
  durata_ore: number | null;
  risorsa: string | null;
  // Nome cliente così come scritto nel timesheet (prima della normalizzazione)
  cliente_originale?: string | null;
};

const CLIENTE_ALTRO = "Altro";

type VoceAltro = { nome: string; eventi: number };

type SavedChart = {
  id: string;
  title: string;
  chart_type: ChartType;
  dimension: string;
  metric: string;
  position: number;
  col_span: number;
};

const UI = {
  bg: "var(--bg)",
  card: "var(--ui-card)",
  border: "var(--border)",
  text: "var(--ui-fg)",
  subtext: "var(--ui-fg-2)",
  primary: "#1A3DC2",
  danger: "var(--ui-danger-text)",
};

const DIMENSIONS = [
  { value: "cliente", label: "Cliente" },
  { value: "risorsa", label: "Risorsa" },
  { value: "tipo_attivita", label: "Tipo attività" },
  { value: "attivita", label: "Attività" },
  { value: "tag_attivita", label: "TAG attività" },
  { value: "mese", label: "Mese" },
  { value: "giorno", label: "Giorno" },
];

const METRICS = [
  { value: "durata_ore", label: "Somma ore" },
  { value: "durata_minuti", label: "Somma minuti" },
  { value: "eventi", label: "Numero eventi" },
];

const CHART_TYPES = [
  { value: "bar", label: "Barre verticali" },
  { value: "horizontal_bar", label: "Barre orizzontali" },
  { value: "line", label: "Linea" },
  { value: "pie", label: "Torta" },
];

const COL_SPANS = [
  { value: 1, label: "1/4" },
  { value: 2, label: "2/4" },
  { value: 3, label: "3/4" },
  { value: 4, label: "4/4" },
];

const PIE_COLORS = [
  "#1A3DC2",
  "#2563eb",
  "#60a5fa",
  "#93c5fd",
  "#bfdbfe",
  "#1d4ed8",
];

function formatHours(h: number) {
  return `${Math.round(h * 100) / 100}`.replace(".", ",");
}

function parseDate(d: string | null) {
  if (!d) return null;
  const date = new Date(d);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Data locale in formato YYYY-MM-DD (senza conversioni UTC)
function toDateKey(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// Chiave giorno di una riga: se è una data pura usa la stringa, altrimenti la data locale
function rowDateKey(value: string | null) {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = parseDate(value);
  return date ? toDateKey(date) : null;
}

function getPresetRange(preset: DatePreset): { from: string; to: string } {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Lunedì della settimana corrente
  const monday = new Date(today);
  const day = monday.getDay(); // 0 = domenica
  monday.setDate(monday.getDate() - (day === 0 ? 6 : day - 1));

  switch (preset) {
    case "currentWeek": {
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      return { from: toDateKey(monday), to: toDateKey(sunday) };
    }
    case "lastWeek": {
      const start = new Date(monday);
      start.setDate(monday.getDate() - 7);
      const end = new Date(monday);
      end.setDate(monday.getDate() - 1);
      return { from: toDateKey(start), to: toDateKey(end) };
    }
    case "last15": {
      const start = new Date(today);
      start.setDate(today.getDate() - 14);
      return { from: toDateKey(start), to: toDateKey(today) };
    }
    case "currentMonth": {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { from: toDateKey(start), to: toDateKey(end) };
    }
    case "lastMonth": {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      return { from: toDateKey(start), to: toDateKey(end) };
    }
    case "last30": {
      const start = new Date(today);
      start.setDate(today.getDate() - 29);
      return { from: toDateKey(start), to: toDateKey(today) };
    }
    case "last90": {
      const start = new Date(today);
      start.setDate(today.getDate() - 89);
      return { from: toDateKey(start), to: toDateKey(today) };
    }
  }
}

function getDimensionValue(row: TimesheetEvent, dimension: string) {
  if (dimension === "mese") return row.data_inizio?.slice(0, 7) || "Senza mese";
  if (dimension === "giorno") return row.data_inizio || "Senza giorno";

  const value = row[dimension as keyof TimesheetEvent];
  return String(value || "").trim() || "Non valorizzato";
}

function getMetricValue(row: TimesheetEvent, metric: string) {
  if (metric === "eventi") return 1;
  if (metric === "durata_minuti") return Number(row.durata_minuti || 0);
  return Number(row.durata_ore || 0);
}

function buildChartData(
  rows: TimesheetEvent[],
  dimension: string,
  metric: string
) {
  const map = new Map<string, number>();

  for (const row of rows) {
    const keys =
      dimension === "tag_attivita"
        ? row.attivita_json?.length
          ? row.attivita_json
          : ["Senza TAG"]
        : [getDimensionValue(row, dimension)];

    for (const key of keys) {
      map.set(key, (map.get(key) || 0) + getMetricValue(row, metric));
    }
  }

  const data = Array.from(map.entries()).map(([label, value]) => ({
    label,
    value: Number(value.toFixed(2)),
  }));

  if (dimension === "mese" || dimension === "giorno") {
    return data.sort((a, b) => a.label.localeCompare(b.label)).slice(0, 30);
  }

  return data.sort((a, b) => b.value - a.value).slice(0, 20);
}

function metricFormatter(metric: string) {
  if (metric === "durata_ore") return (n: number) => `${formatHours(n)} h`;
  if (metric === "durata_minuti") return (n: number) => `${Math.round(n)} min`;
  return (n: number) => `${Math.round(n)}`;
}

export default function ReportBuilderPage() {
  const supabase = createClient();

  const [allRows, setAllRows] = useState<TimesheetEvent[]>([]);
  const [anagraficaClienti, setAnagraficaClienti] = useState<ClienteAnagrafica[]>([]);
  const [vociAltro, setVociAltro] = useState<VoceAltro[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savedCharts, setSavedCharts] = useState<SavedChart[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [tagFilter, setTagFilter] = useState("Tutti");
  const [risorsaFilter, setRisorsaFilter] = useState("Tutte");
  const [clienteFilter, setClienteFilter] = useState("Tutti");
  const [tipoFilter, setTipoFilter] = useState("Tutte");
  const [dateFrom, setDateFrom] = useState(
    () => getPresetRange(DEFAULT_DATE_PRESET).from
  );
  const [dateTo, setDateTo] = useState(
    () => getPresetRange(DEFAULT_DATE_PRESET).to
  );
  const [search, setSearch] = useState("");

  const [chartTitle, setChartTitle] = useState("Nuovo grafico");
  const [chartType, setChartType] = useState<ChartType>("bar");
  const [chartDimension, setChartDimension] = useState("cliente");
  const [chartMetric, setChartMetric] = useState("durata_ore");
  const [chartColSpan, setChartColSpan] = useState(1);

  useEffect(() => {
    void loadData();
    void loadCharts();
  }, []);

  // Supabase restituisce al massimo 1000 righe per richiesta: legge tutte le pagine
  async function fetchAllTimesheetEvents(): Promise<{
    data: TimesheetEvent[];
    error: { message: string } | null;
  }> {
    const PAGE_SIZE = 1000;
    const all: TimesheetEvent[] = [];
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from("timesheet_events")
        .select("*")
        .order("data_inizio", { ascending: false })
        .order("id_attivita", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (error) return { data: [], error };

      const page = (data || []) as TimesheetEvent[];

      // Continua finché arriva una pagina vuota: funziona anche se il limite
      // "Max rows" di Supabase è inferiore a PAGE_SIZE
      if (page.length === 0) break;

      all.push(...page);
      from += page.length;
    }

    return { data: all, error: null };
  }

  async function loadData() {
    setLoading(true);

    setLoadError(null);

    // Clienti letti dalla stessa tabella usata dalla pagina Clienti
    const [eventsRes, clientiRes] = await Promise.all([
      fetchAllTimesheetEvents(),
      supabase.from("clienti").select("id,nome").order("nome"),
    ]);

    if (eventsRes.error) {
      console.error("Errore caricamento timesheet_events:", eventsRes.error);
      setLoadError("Errore nel caricamento del timesheet.");
      setLoading(false);
      return;
    }

    if (clientiRes.error) {
      console.error("Errore caricamento clienti:", clientiRes.error);
      setLoadError("Errore nel caricamento dell'anagrafica clienti.");
    }

    const anagrafica = ((clientiRes.data || []) as ClienteAnagrafica[]).filter(
      (c) => c?.id && c.nome?.trim()
    );
    const matchCliente = createClienteMatcher(anagrafica);
    const nonRiconosciuti = new Map<string, number>();

    const rows = ((eventsRes.data || []) as TimesheetEvent[]).map((row) => {
      const originale = row.cliente?.trim() || null;
      const match = matchCliente(originale, row.id_cliente);

      if (!match) {
        const voce = originale || "(senza cliente)";
        nonRiconosciuti.set(voce, (nonRiconosciuti.get(voce) || 0) + 1);
      }

      return {
        ...row,
        cliente_originale: originale,
        cliente: match ? match.nome : CLIENTE_ALTRO,
        id_cliente: match ? match.id : row.id_cliente,
      };
    });

    setAnagraficaClienti(anagrafica);
    setVociAltro(
      Array.from(nonRiconosciuti, ([nome, eventi]) => ({ nome, eventi })).sort(
        (a, b) => a.nome.localeCompare(b.nome, "it")
      )
    );
    setAllRows(rows);
    setLoading(false);
  }

  async function loadCharts() {
    const { data, error } = await supabase
      .from("report_charts")
      .select("id,title,chart_type,dimension,metric,position,col_span")
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });

    if (!error) setSavedCharts((data || []) as SavedChart[]);
  }

  function applyFilters(sourceRows: TimesheetEvent[], omit: FilterToOmit = null) {
    let rows = [...sourceRows];

    if (omit !== "risorsa" && risorsaFilter !== "Tutte") {
      rows = rows.filter((r) => r.risorsa === risorsaFilter);
    }

    if (omit !== "cliente" && clienteFilter !== "Tutti") {
      rows = rows.filter((r) => r.cliente === clienteFilter);
    }

    if (omit !== "tipo" && tipoFilter !== "Tutte") {
      rows = rows.filter((r) => r.tipo_attivita === tipoFilter);
    }

    if (omit !== "tag" && tagFilter !== "Tutti") {
      rows = rows.filter((r) => r.attivita_json?.includes(tagFilter));
    }

    const s = search.trim().toLowerCase();

    if (s) {
      rows = rows.filter((r) =>
        `${r.cliente} ${r.cliente_originale ?? ""} ${r.risorsa} ${r.tipo_attivita} ${r.attivita} ${r.attivita_json?.join(
          " "
        )} ${r.titolo}`
          .toLowerCase()
          .includes(s)
      );
    }

    if (dateFrom || dateTo) {
      rows = rows.filter((r) => {
        const key = rowDateKey(r.data_inizio);
        if (!key) return false;
        if (dateFrom && key < dateFrom) return false;
        if (dateTo && key > dateTo) return false;
        return true;
      });
    }

    return rows;
  }

  const filteredRows = useMemo(() => {
    return applyFilters(allRows);
  }, [
    allRows,
    risorsaFilter,
    clienteFilter,
    tipoFilter,
    tagFilter,
    search,
    dateFrom,
    dateTo,
  ]);

  const risorse = useMemo(() => {
    return Array.from(
      new Set(
        applyFilters(allRows, "risorsa")
          .map((r) => r.risorsa)
          .filter(Boolean) as string[]
      )
    ).sort();
  }, [allRows, clienteFilter, tipoFilter, tagFilter, search, dateFrom, dateTo]);

  // Elenco clienti preso dall'anagrafica (tabella `clienti`)
  const clienti = useMemo(() => {
    const nomi = anagraficaClienti.map((c) => c.nome.trim());
    const haAltro = allRows.some((r) => r.cliente === CLIENTE_ALTRO);

    return [
      ...Array.from(new Set(nomi)).sort((a, b) => a.localeCompare(b, "it")),
      ...(haAltro ? [CLIENTE_ALTRO] : []),
    ];
  }, [anagraficaClienti, allRows]);

  const tipi = useMemo(() => {
    return Array.from(
      new Set(
        applyFilters(allRows, "tipo")
          .map((r) => r.tipo_attivita)
          .filter(Boolean) as string[]
      )
    ).sort();
  }, [allRows, risorsaFilter, clienteFilter, tagFilter, search, dateFrom, dateTo]);

  const tags = useMemo(() => {
    const set = new Set<string>();

    applyFilters(allRows, "tag").forEach((row) => {
      row.attivita_json?.forEach((tag) => {
        if (tag) set.add(tag);
      });
    });

    return Array.from(set).sort();
  }, [allRows, risorsaFilter, clienteFilter, tipoFilter, search, dateFrom, dateTo]);

  useEffect(() => {
    if (risorsaFilter !== "Tutte" && !risorse.includes(risorsaFilter)) {
      setRisorsaFilter("Tutte");
    }

    if (clienteFilter !== "Tutti" && !clienti.includes(clienteFilter)) {
      setClienteFilter("Tutti");
    }

    if (tipoFilter !== "Tutte" && !tipi.includes(tipoFilter)) {
      setTipoFilter("Tutte");
    }

    if (tagFilter !== "Tutti" && !tags.includes(tagFilter)) {
      setTagFilter("Tutti");
    }
  }, [
    risorse,
    clienti,
    tipi,
    tags,
    risorsaFilter,
    clienteFilter,
    tipoFilter,
    tagFilter,
  ]);

  const kpis = useMemo(() => {
    const ore = filteredRows.reduce(
      (sum, r) => sum + Number(r.durata_ore || 0),
      0
    );

    return {
      ore,
      eventi: filteredRows.length,
      clienti: new Set(
        filteredRows
          .map((r) => r.cliente)
          .filter((c) => c && c !== CLIENTE_ALTRO)
      ).size,
      risorse: new Set(filteredRows.map((r) => r.risorsa).filter(Boolean)).size,
    };
  }, [filteredRows]);

  const previewData = useMemo(
    () => buildChartData(filteredRows, chartDimension, chartMetric),
    [filteredRows, chartDimension, chartMetric]
  );

  async function saveChart() {
    setSaving(true);

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      void alertDialog("Devi essere autenticato.");
      setSaving(false);
      return;
    }

    const nextPosition =
      savedCharts.length > 0
        ? Math.max(...savedCharts.map((c) => Number(c.position || 0))) + 1
        : 1;

    const { error } = await supabase.from("report_charts").insert({
      user_id: user.id,
      title: chartTitle.trim() || "Grafico senza titolo",
      chart_type: chartType,
      dimension: chartDimension,
      metric: chartMetric,
      col_span: chartColSpan,
      position: nextPosition,
    });

    setSaving(false);

    if (error) {
      void alertDialog(error.message);
      return;
    }

    setChartTitle("Nuovo grafico");
    setChartType("bar");
    setChartColSpan(1);
    await loadCharts();
  }

  async function deleteChart(id: string) {
    if (
      !(await confirmDialog({
        title: "Eliminare questo grafico?",
        message: "Il grafico sparirà dal report. L'operazione non si può annullare.",
        confirmLabel: "Elimina grafico",
        tone: 'danger',
      }))
    )
      return;

    const { error } = await supabase.from("report_charts").delete().eq("id", id);

    if (error) {
      void alertDialog(error.message);
      return;
    }

    await loadCharts();
  }

  async function updateChartSize(chart: SavedChart, colSpan: number) {
    setSavedCharts((prev) =>
      prev.map((c) => (c.id === chart.id ? { ...c, col_span: colSpan } : c))
    );

    const { error } = await supabase
      .from("report_charts")
      .update({ col_span: colSpan })
      .eq("id", chart.id);

    if (error) {
      void alertDialog(error.message);
      await loadCharts();
    }
  }

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;

    if (!over || active.id === over.id) return;

    const oldIndex = savedCharts.findIndex((c) => c.id === active.id);
    const newIndex = savedCharts.findIndex((c) => c.id === over.id);

    const reordered = arrayMove(savedCharts, oldIndex, newIndex).map(
      (chart, index) => ({
        ...chart,
        position: index + 1,
      })
    );

    setSavedCharts(reordered);

    const results = await Promise.all(
      reordered.map((chart) =>
        supabase
          .from("report_charts")
          .update({ position: chart.position })
          .eq("id", chart.id)
      )
    );

    const hasError = results.find((r) => r.error);

    if (hasError?.error) {
      void alertDialog(hasError.error.message);
      await loadCharts();
    }
  }

  function renderChart(
    data: { label: string; value: number }[],
    type: ChartType,
    metric: string
  ) {
    if (data.length === 0) {
      return (
        <div style={{ fontSize: 12, color: UI.subtext }}>
          Nessun dato disponibile.
        </div>
      );
    }

    const formatter = metricFormatter(metric);

    if (type === "line") {
      return (
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip formatter={(v) => formatter(Number(v))} />
            <Line dataKey="value" stroke={UI.primary} strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      );
    }

    if (type === "pie") {
      return (
        <ResponsiveContainer width="100%" height={300}>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="label" label>
              {data.map((_, index) => (
                <Cell
                  key={index}
                  fill={PIE_COLORS[index % PIE_COLORS.length]}
                />
              ))}
            </Pie>
            <Tooltip formatter={(v) => formatter(Number(v))} />
          </PieChart>
        </ResponsiveContainer>
      );
    }

    if (type === "horizontal_bar") {
      return (
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={data} layout="vertical">
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis type="number" tick={{ fontSize: 11 }} />
            <YAxis
              type="category"
              dataKey="label"
              tick={{ fontSize: 11 }}
              width={120}
            />
            <Tooltip formatter={(v) => formatter(Number(v))} />
            <Bar dataKey="value" fill={UI.primary} radius={[0, 8, 8, 0]} />
          </BarChart>
        </ResponsiveContainer>
      );
    }

    return (
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="label" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} />
          <Tooltip formatter={(v) => formatter(Number(v))} />
          <Bar dataKey="value" fill={UI.primary} radius={[8, 8, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  return (
    <div className="ui-page is-full !gap-6">
      <PageHeader
        title="Report"
        subtitle="Ore ed eventi dei clienti, in una dashboard personalizzabile su 4 colonne."
        showSearch={false}
      />
    <div style={{ color: UI.text }}>
      <div style={headerStyle}>

        <div style={filtersStyle}>
          <FilterSelect
            label="Risorsa"
            value={risorsaFilter}
            onChange={setRisorsaFilter}
            options={["Tutte", ...risorse]}
          />

          <FilterSelect
            label="Cliente"
            labelExtra={
              vociAltro.length > 0 ? <InfoAltroTooltip voci={vociAltro} /> : null
            }
            value={clienteFilter}
            onChange={setClienteFilter}
            options={["Tutti", ...clienti]}
          />

          <FilterSelect
            label="Tipo attività"
            value={tipoFilter}
            onChange={setTipoFilter}
            options={["Tutte", ...tipi]}
          />

          <FilterSelect
            label="TAG"
            value={tagFilter}
            onChange={setTagFilter}
            options={["Tutti", ...tags]}
          />

          <DateRangeFilter
            from={dateFrom}
            to={dateTo}
            onChange={(from, to) => {
              setDateFrom(from);
              setDateTo(to);
            }}
          />

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={labelStyle}>Cerca</label>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ad esempio Esselunga"
              style={inputStyle}
            />
          </div>

          <button
            style={buttonStyle}
            onClick={() => {
              setRisorsaFilter("Tutte");
              setClienteFilter("Tutti");
              setTipoFilter("Tutte");
              setTagFilter("Tutti");
              const defaultRange = getPresetRange(DEFAULT_DATE_PRESET);
              setDateFrom(defaultRange.from);
              setDateTo(defaultRange.to);
              setSearch("");
            }}
          >
            Azzera filtri
          </button>

          <button
            style={{ ...buttonStyle, background: "var(--cobalt-500)", color: "var(--paper-100)" }}
            onClick={() => void loadData()}
          >
            {loading ? "Caricamento..." : "Ricarica"}
          </button>
        </div>
      </div>

      <main style={{ padding: 14, display: "grid", gap: 14 }}>
        {loadError && (
          <div role="alert"
            style={{ ...noticeStyle, borderColor: "var(--st-danger)", background: "var(--ui-card)", color: "var(--ui-danger-text)" }}>
            {loadError}
          </div>
        )}


        <div style={kpiGridStyle}>
          <KPI label="Ore totali" value={`${formatHours(kpis.ore)} h`} />
          <KPI label="Eventi" value={String(kpis.eventi)} />
          <KPI label="Clienti" value={String(kpis.clienti)} />
          <KPI label="Risorse" value={String(kpis.risorse)} />
        </div>

        <section style={cardStyle}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>
            Crea grafico
          </div>

          <div style={builderStyle}>
            <TextInput
              label="Titolo"
              value={chartTitle}
              onChange={setChartTitle}
            />

            <FilterSelect
              label="Tipo grafico"
              value={chartType}
              onChange={(v) => setChartType(v as ChartType)}
              options={CHART_TYPES.map((c) => c.value)}
              labels={Object.fromEntries(
                CHART_TYPES.map((c) => [c.value, c.label])
              )}
            />

            <FilterSelect
              label="Dimensione"
              value={chartDimension}
              onChange={setChartDimension}
              options={DIMENSIONS.map((d) => d.value)}
              labels={Object.fromEntries(
                DIMENSIONS.map((d) => [d.value, d.label])
              )}
            />

            <FilterSelect
              label="Metrica"
              value={chartMetric}
              onChange={setChartMetric}
              options={METRICS.map((m) => m.value)}
              labels={Object.fromEntries(METRICS.map((m) => [m.value, m.label]))}
            />

            <FilterSelect
              label="Larghezza"
              value={String(chartColSpan)}
              onChange={(v) => setChartColSpan(Number(v))}
              options={COL_SPANS.map((c) => String(c.value))}
              labels={Object.fromEntries(
                COL_SPANS.map((c) => [String(c.value), c.label])
              )}
            />

            <button
              style={{ ...buttonStyle, background: UI.primary, color: "#fff" }}
              onClick={() => void saveChart()}
              disabled={saving}
            >
              {saving ? "Salvataggio..." : "Salva grafico"}
            </button>
          </div>

          <div style={{ marginTop: 16 }}>
            {renderChart(previewData, chartType, chartMetric)}
          </div>
        </section>

        <DndContext collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext
            items={savedCharts.map((chart) => chart.id)}
            strategy={rectSortingStrategy}
          >
            <section style={dashboardGridStyle}>
              {savedCharts.map((chart) => {
                const data = buildChartData(
                  filteredRows,
                  chart.dimension,
                  chart.metric
                );

                return (
                  <SortableChartCard
                    key={chart.id}
                    chart={chart}
                    onDelete={deleteChart}
                    onResize={updateChartSize}
                  >
                    {renderChart(data, chart.chart_type, chart.metric)}
                  </SortableChartCard>
                );
              })}
            </section>
          </SortableContext>
        </DndContext>
      </main>
    </div>
    </div>
  );
}

function SortableChartCard({
  chart,
  children,
  onDelete,
  onResize,
}: {
  chart: SavedChart;
  children: React.ReactNode;
  onDelete: (id: string) => void;
  onResize: (chart: SavedChart, colSpan: number) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: chart.id });

  return (
    <div
      ref={setNodeRef}
      style={{
        ...cardStyle,
        gridColumn: `span ${chart.col_span || 1}`,
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : 1,
      }}
    >
      <div style={chartHeaderStyle}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>{chart.title}</div>
          <div style={{ fontSize: 12, color: UI.subtext }}>
            {chart.chart_type} · {chart.dimension} · {chart.metric}
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <select
            value={chart.col_span || 1}
            onChange={(e) => onResize(chart, Number(e.target.value))}
            style={smallSelectStyle}
          >
            <option value={1}>1/4</option>
            <option value={2}>2/4</option>
            <option value={3}>3/4</option>
            <option value={4}>4/4</option>
          </select>

          <button type="button" style={dragButtonStyle} aria-label={`Sposta il grafico ${chart.title}`} {...attributes} {...listeners}>
            Sposta
          </button>

          <button
            style={{ ...buttonStyle, color: UI.danger }}
            onClick={() => onDelete(chart.id)}
          >
            Elimina
          </button>
        </div>
      </div>

      {children}
    </div>
  );
}

function KPI({ label, value }: { label: string; value: string }) {
  return (
    <div style={cardStyle}>
      <div style={{ fontSize: 22, fontWeight: 800, color: UI.primary }}>
        {value}
      </div>
      <div style={{ fontSize: 12, color: UI.subtext }}>{label}</div>
    </div>
  );
}

function TextInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <label style={labelStyle}>{label}</label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={inputStyle}
      />
    </div>
  );
}

function DateRangeFilter({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  const activePreset = DATE_PRESETS.find((p) => {
    const range = getPresetRange(p.value);
    return range.from === from && range.to === to;
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <label style={labelStyle}>
        Periodo{activePreset ? ` · ${activePreset.label}` : ""}
      </label>

      <div
        ref={wrapperRef}
        style={{ position: "relative", display: "flex", alignItems: "center", gap: 6 }}
      >
        <span style={{ fontSize: 12, color: "#555" }}>Da</span>
        <input
          type="date"
          value={from}
          max={to || undefined}
          onChange={(e) => onChange(e.target.value, to)}
          style={inputStyle}
        />

        <span style={{ fontSize: 12, color: "#555" }}>A</span>
        <input
          type="date"
          value={to}
          min={from || undefined}
          onChange={(e) => onChange(from, e.target.value)}
          style={inputStyle}
        />

        <button
          type="button"
          aria-label="Seleziona periodo predefinito"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          style={{ ...buttonStyle, padding: "8px 9px", lineHeight: 1 }}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path
              d="M2.5 4.5 6 8l3.5-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        {open && (
          <div role="listbox" style={presetMenuStyle}>
            {DATE_PRESETS.map((preset) => {
              const isActive = activePreset?.value === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onClick={() => {
                    const range = getPresetRange(preset.value);
                    onChange(range.from, range.to);
                    setOpen(false);
                  }}
                  style={{
                    ...presetItemStyle,
                    background: isActive ? "#f1f5f9" : "transparent",
                    fontWeight: isActive ? 600 : 400,
                  }}
                >
                  {preset.label}
                </button>
              );
            })}

            {(from || to) && (
              <button
                type="button"
                onClick={() => {
                  onChange("", "");
                  setOpen(false);
                }}
                style={{
                  ...presetItemStyle,
                  borderTop: "1px solid #eee",
                  color: "#888",
                }}
              >
                Cancella date
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function InfoAltroTooltip({ voci }: { voci: VoceAltro[] }) {
  const [open, setOpen] = useState(false);
  const totaleEventi = voci.reduce((sum, v) => sum + v.eventi, 0);

  return (
    <span
      style={{ position: "relative", display: "inline-flex" }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <span
        tabIndex={0}
        role="button"
        aria-label={`Voci raggruppate in "${CLIENTE_ALTRO}"`}
        style={{ display: "inline-flex", color: "#64748b", cursor: "help" }}
      >
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M8 7v4.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="8" cy="4.8" r="0.95" fill="currentColor" />
        </svg>
      </span>

      {open && (
        <div role="tooltip" style={tooltipStyle}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>
            Voci in &quot;{CLIENTE_ALTRO}&quot; ({voci.length} voci · {totaleEventi} eventi)
          </div>
          <div style={{ fontSize: 11, color: "#cbd5e1", marginBottom: 8 }}>
            Nomi non presenti nell&apos;anagrafica Clienti
          </div>
          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 3 }}>
            {voci.map((v) => (
              <li
                key={v.nome}
                style={{ display: "flex", justifyContent: "space-between", gap: 12 }}
              >
                <span>{v.nome}</span>
                <span style={{ color: "#94a3b8", whiteSpace: "nowrap" }}>{v.eventi}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </span>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  labels = {},
  labelExtra,
}: {
  label: string;
  labelExtra?: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  labels?: Record<string, string>;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <label style={{ ...labelStyle, display: "flex", alignItems: "center", gap: 4 }}>
        {label}
        {labelExtra}
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={inputStyle}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {labels[option] || option}
          </option>
        ))}
      </select>
    </div>
  );
}

const headerStyle: React.CSSProperties = {
  position: "sticky",
  top: 0,
  zIndex: 10,
  background: "var(--ui-card)",
  borderBottom: "1px solid var(--border)",
  padding: 20,
  display: "flex",
  justifyContent: "space-between",
  gap: 14,
  flexWrap: "wrap",
  alignItems: "end",
};

const filtersStyle: React.CSSProperties = {
  display: "flex",
  gap: 10,
  flexWrap: "wrap",
  alignItems: "end",
  padding: 12,
  border: "1px solid var(--border)",
  borderRadius: 8,
  background: "var(--ui-card)",
};

const builderStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
  gap: 10,
  alignItems: "end",
};

const dashboardGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
  gap: 14,
  alignItems: "start",
};

const kpiGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
  gap: 14,
};

const cardStyle: React.CSSProperties = {
  background: "var(--ui-card)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  padding: 14,
};

const chartHeaderStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 10,
  marginBottom: 12,
};

const inputStyle: React.CSSProperties = {
  padding: "8px 10px",
  border: "1px solid var(--ui-field-border)",
  borderRadius: 8,
  background: "var(--ui-card)",
  fontSize: 12,
  outline: "none",
};

const smallSelectStyle: React.CSSProperties = {
  ...inputStyle,
  padding: "6px 8px",
};

const buttonStyle: React.CSSProperties = {
  padding: "8px 10px",
  border: "1px solid var(--ui-field-border)",
  borderRadius: 8,
  background: "var(--ui-card)",
  cursor: "pointer",
  fontSize: 12,
};

const dragButtonStyle: React.CSSProperties = {
  ...buttonStyle,
  cursor: "grab",
};

const labelStyle: React.CSSProperties = {
  fontSize: 11,
  color: "var(--ui-fg-2)",
};

const presetMenuStyle: React.CSSProperties = {
  position: "absolute",
  top: "calc(100% + 6px)",
  right: 0,
  zIndex: 50,
  minWidth: 190,
  display: "flex",
  flexDirection: "column",
  padding: 4,
  background: "var(--ui-card)",
  border: "1px solid var(--ui-field-border)",
  borderRadius: 8,
  boxShadow: "0 8px 24px rgba(0,0,0,0.08)",
};

const presetItemStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "8px 10px",
  border: "none",
  borderRadius: 8,
  cursor: "pointer",
  fontSize: 12,
  color: "var(--ui-fg)",
};

const noticeStyle: React.CSSProperties = {
  padding: "10px 12px",
  border: "1px solid var(--st-warn)",
  borderRadius: 8,
  background: "var(--ui-card)",
  color: "var(--ui-fg)",
  fontSize: 12,
};

const tooltipStyle: React.CSSProperties = {
  position: "absolute",
  top: "calc(100% + 8px)",
  left: -8,
  zIndex: 60,
  width: 280,
  maxHeight: 320,
  overflowY: "auto",
  padding: "10px 12px",
  borderRadius: 8,
  background: "var(--ui-ink-bg)",
  color: "var(--ui-ink-fg)",
  fontSize: 12,
  fontWeight: 400,
  lineHeight: 1.4,
  boxShadow: "0 10px 30px rgba(0,0,0,0.18)",
};
