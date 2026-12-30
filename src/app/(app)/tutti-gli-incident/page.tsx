'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase';
import { useRealtimeTable } from '@/hooks/useRealtimeTable';
import { sendTicketChangeNotification } from '@/lib/ticket-notifications';
import {
  ArrowLeft,
  ChevronRight,
  Search,
  Settings2,
  Eye,
  EyeOff,
  FilterX,
  AlertTriangle,
  ExternalLink,
  Pin,
  PinOff,
  CheckCircle2,
  CircleOff,
  Download,
  Repeat,Repeat2,
} from 'lucide-react';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

import AppPage from '@/components/ui/AppPage';
import AppCard from '@/components/ui/AppCard';
import AppButton from '@/components/ui/AppButton';

import {
  APPLICATIVI_LIST,
  PRIORITA_LIST,
  ATTIVITA_LIST,
  SPRINT_LIST,
  STATO_TICKET_LIST,
  type Ticket,
} from '@/components/parametri_ticket/attivita';
import ExcelExportDialog from '@/components/ui/ExcelExportDialog';

type ColumnConfig = {
  id: string;
  label: string;
  visible: boolean;
  pinned: boolean;
};

type Profilo = {
  id: string;
  nome_completo: string;
};

type Cliente = {
  id: string;
  nome: string;
};

type TicketRow = Ticket & {
  clienti?: Cliente | null;
  profili?: Profilo | null;
  numero_ore?: number;
  ricorsivo?:boolean;
};

const DEFAULT_COLUMNS: ColumnConfig[] = [
  { id: 'n_tag', label: 'INC Padre', visible: true, pinned: false },
  { id: 'inc_figlio', label: 'INC Figlio', visible: true, pinned: false },
  { id: 'numero_storia', label: 'N° Storia', visible: true, pinned: false },
  { id: 'titolo', label: 'Titolo', visible: true, pinned: false },
  { id: 'priorita', label: 'Priorità', visible: true, pinned: false },
  { id: 'ricorsivo', label: 'Ricorsivo', visible: true, pinned: false },
  { id: 'stato', label: 'Stato', visible: true, pinned: false },
  { id: 'progress', label: 'Avanzamento %', visible: true, pinned: false },
  { id: 'assignee', label: 'Assegnatario', visible: true, pinned: false },
  { id: 'applicativo', label: 'App', visible: true, pinned: false },
  { id: 'tipo_di_attivita', label: 'Attività', visible: true, pinned: false },
  { id: 'cliente', label: 'Cliente', visible: true, pinned: false },
  { id: 'sprint', label: 'Sprint', visible: true, pinned: false },
  { id: 'rilascio_in_collaudo', label: 'Rilascio Collaudo', visible: true, pinned: false },
  { id: 'rilascio_in_produzione', label: 'Rilascio Produzione', visible: true, pinned: false },
  { id: 'data_apertura_attivita', label: 'Apertura Attività', visible: true, pinned: false },
  { id: 'data_chiusura_attivita', label: 'Chiusura Attività', visible: true, pinned: false },
  { id: 'ultimo_ping', label: 'Ultimo Ping', visible: true, pinned: false },
  { id: 'numero_ore', label: 'N° Ore', visible: true, pinned: false },
];

const getColWidthValue = (id: string) => {
  switch (id) {
    case 'titolo':
      return 400;
    case 'stato':
      return 180;
    case 'tipo_di_attivita':
      return 180;
    case 'n_tag':
      return 130;
    case 'inc_figlio':
      return 140;
    case 'progress':
      return 150;
    case 'cliente':
      return 140;
    case 'assignee':
      return 140;
    case 'ultimo_ping':
      return 120;
    case 'numero_ore':
      return 110;
    case 'ricorsivo':
  return 120;
    default:
      return 130;
  }
};

/** Tono dell'etichetta di stato, dai colori di stato del design system. */
const tonoStato = (stato?: string | null) => {
  const s = (stato || '').toLowerCase();
  if (!s) return 'idle';
  if (s.startsWith('completato')) return 'ok';
  if (s.startsWith('attenzione')) return 'danger';
  if (s === 'in lavorazione') return 'work';
  if (s.startsWith('in attesa') || s === 'in stand-by' || s.includes('sospesa')) return 'warn';
  return 'idle';
};

const getColWidthClass = (id: string) => {
  switch (id) {
    case 'titolo':
      return 'min-w-[400px]';
    case 'stato':
      return 'min-w-[180px]';
    case 'tipo_di_attivita':
      return 'min-w-[180px]';
    case 'n_tag':
      return 'min-w-[130px]';
    case 'inc_figlio':
      return 'min-w-[140px]';
    case 'ricorsivo':
  return 'min-w-[120px]';
    case 'progress':
      return 'min-w-[150px]';
    case 'cliente':
      return 'min-w-[140px]';
    case 'assignee':
      return 'min-w-[140px]';
    case 'ultimo_ping':
      return 'min-w-[120px]';
    case 'numero_ore':
      return 'min-w-[110px]';
    default:
      return 'min-w-[130px]';
  }
};

const normalizeColumns = (cols: ColumnConfig[]) => {
  const pinned = cols.filter((c) => c.pinned);
  const unpinned = cols.filter((c) => !c.pinned);
  return [...pinned, ...unpinned];
};

const mergeColumnConfig = (
  defaults: ColumnConfig[],
  saved?: ColumnConfig[] | null
): ColumnConfig[] => {
  if (!saved?.length) return defaults;

  const savedMap = new Map(saved.map((col) => [col.id, col]));
  const merged = defaults.map((def) => ({
    ...def,
    ...(savedMap.get(def.id) || {}),
  }));

  return normalizeColumns(merged);
};

type SortableColumnItemProps = {
  col: ColumnConfig;
  onToggleColumn: (id: string) => void;
  onTogglePinColumn: (id: string) => void;
};

function SortableColumnItem({
  col,
  onToggleColumn,
  onTogglePinColumn,
}: SortableColumnItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: col.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center justify-between p-2 rounded-xl border transition-all ${
        col.visible
          ? 'bg-white border-slate-200'
          : 'bg-slate-50 border-transparent opacity-50'
      } ${isDragging ? 'opacity-60 shadow-lg scale-[0.98] z-50' : ''}`}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onToggleColumn(col.id)}
          className="flex items-center gap-2 text-[11px] font-bold uppercase"
        >
          {col.visible ? (
            <Eye size={12} className="text-blue-500" />
          ) : (
            <EyeOff size={12} />
          )}
          {col.label}
        </button>

        <button
          type="button"
          onClick={() => onTogglePinColumn(col.id)}
          className={`p-1 rounded hover:bg-slate-100 ${
            col.pinned ? 'text-amber-500' : 'text-slate-400'
          }`}
          title={col.pinned ? 'Sblocca colonna' : 'Blocca colonna'}
        >
          {col.pinned ? <Pin size={12} /> : <PinOff size={12} />}
        </button>
      </div>

      <button
        type="button"
        {...attributes}
        {...listeners}
        className="px-2 py-1 text-[11px] font-bold uppercase text-slate-400 rounded hover:bg-slate-100 cursor-grab active:cursor-grabbing"
        title="Trascina"
      >
        Drag
      </button>
    </div>
  );
}

export default function StoricoTicketPage() {
  const supabase = useMemo(() => createClient(), []);
  const [selectedRicorsivo, setSelectedRicorsivo] = useState<'' | 'si' | 'no'>('');
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showConfig, setShowConfig] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [columnOrder, setColumnOrder] = useState<ColumnConfig[]>(DEFAULT_COLUMNS);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCliente, setSelectedCliente] = useState('');
  const [selectedAssegnatario, setSelectedAssegnatario] = useState('');
  const [selectedSprint, setSelectedSprint] = useState('');
  const [selectedAttivita, setSelectedAttivita] = useState('');
  const [filterAttenzioneBusiness, setFilterAttenzioneBusiness] = useState(false);
  // INC figlio ancora da aprire: n_tag vuoto ma INC padre presente.
  const [filterIncFiglioMancante, setFilterIncFiglioMancante] = useState(false);
  const [selectedStato, setSelectedStato] = useState('');

  const [listaAssegnatari, setListaAssegnatari] = useState<Profilo[]>([]);
  const [listaClienti, setListaClienti] = useState<Cliente[]>([]);
  async function fetchTagHoursMap(): Promise<Record<string, number>> {
  const sheetId = '1HrbA7vxZOuCK2bR6XQIy5nq4fVJhYh-SYsmDVGUGbco';
  const gid = '1523798548';
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?gid=${gid}&tqx=out:json`;

  const res = await fetch(url);
  const text = await res.text();

  const jsonText = text.substring(47, text.length - 2);
  const data = JSON.parse(jsonText);

  const rows = data?.table?.rows || [];
  const tagHoursMap: Record<string, number> = {};

  const normalizeNumber = (value: unknown) => {
    if (typeof value === 'number') return value;
    if (typeof value === 'string') {
      return parseFloat(value.replace(/\./g, '').replace(',', '.')) || 0;
    }
    return 0;
  };

  for (const row of rows) {
    const tag = row?.c?.[0]?.v?.toString()?.trim();
    const hours = normalizeNumber(row?.c?.[1]?.v);

    if (!tag) continue;

    tagHoursMap[tag] = (tagHoursMap[tag] || 0) + hours;
  }

  return tagHoursMap;
}
  const [sortConfig, setSortConfig] = useState<{
    key: string | null;
    direction: 'asc' | 'desc';
  }>({
    key: 'n_tag',
    direction: 'desc',
  });

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    })
  );

  const handleSort = (key: string) => {
    setSortConfig((prev) => {
      if (prev.key === key) {
        return {
          key,
          direction: prev.direction === 'asc' ? 'desc' : 'asc',
        };
      }
      return {
        key,
        direction: 'asc',
      };
    });
  };

  useEffect(() => {
    async function init() {
      try {
        setLoading(true);

        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
            setCurrentUserId(user.id);
            setSelectedAssegnatario(user.id);

            const { data: profilo, error: profiloError } = await supabase
              .from('profili')
              .select('all_ticket_settings_colonne')
              .eq('id', user.id)
              .single();

            if (profiloError) throw profiloError;

            setColumnOrder(
              mergeColumnConfig(DEFAULT_COLUMNS, profilo?.all_ticket_settings_colonne)
            );
          } else {
            setColumnOrder(DEFAULT_COLUMNS);
          }

        const [tRes, pRes, cRes, tagHoursMap] = await Promise.all([
            supabase
              .from('incident')
              .select('*, clienti:cliente_id(id, nome), profili:assignee(id, nome_completo)')
              .order('ultimo_ping', { ascending: false }),
            supabase.from('profili').select('id, nome_completo'),
            supabase.from('clienti').select('id, nome'),
            fetchTagHoursMap(),
          ]);

        if (tRes.error) throw tRes.error;
        if (pRes.error) throw pRes.error;
        if (cRes.error) throw cRes.error;

        const ticketsWithHours: TicketRow[] = ((tRes.data as TicketRow[]) || []).map((ticket) => ({
      ...ticket,
      numero_ore: ticket.n_tag ? tagHoursMap[ticket.n_tag] || 0 : 0,
    }));

    setTickets(ticketsWithHours);
        setListaAssegnatari((pRes.data as Profilo[]) || []);
        setListaClienti((cRes.data as Cliente[]) || []);
      } catch (err: any) {
        setError(err.message || 'Errore durante il caricamento');
      } finally {
        setLoading(false);
      }
    }

    init();
  }, [supabase]);

  useRealtimeTable({
    supabase,
    table: 'incident',
    onChange: async () => {
      const [tRes, tagHoursMap] = await Promise.all([
        supabase
          .from('incident')
          .select('*, clienti:cliente_id(id, nome), profili:assignee(id, nome_completo)')
          .order('ultimo_ping', { ascending: false }),
        fetchTagHoursMap(),
      ]);

      if (tRes.error || !tRes.data) return;

      const ticketsWithHours: TicketRow[] = (tRes.data as TicketRow[]).map((ticket) => ({
        ...ticket,
        numero_ore: ticket.n_tag ? tagHoursMap[ticket.n_tag] || 0 : 0,
      }));

      setTickets(ticketsWithHours);
    },
  });

  const handleUpdate = async (id: string, field: string, value: any) => {
    const updatePayload: Record<string, any> = { [field]: value };

    const { error } = await supabase.from('incident').update(updatePayload).eq('id', id);

    if (!error) {
      // Notifica realtime agli assegnatari (ticket pre-modifica + patch)
      const previousTicket = tickets.find((t) => t.id === id);
      void sendTicketChangeNotification(
        supabase,
        { ...(previousTicket ?? {}), id },
        updatePayload
      );

  const [{ data }, tagHoursMap] = await Promise.all([
    supabase
      .from('incident')
      .select('*, clienti:cliente_id(id, nome), profili:assignee(id, nome_completo)')
      .eq('id', id)
      .single(),
    fetchTagHoursMap(),
  ]);

  if (data) {
    const updatedTicket = data as TicketRow;

    setTickets((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...updatedTicket,
              numero_ore: updatedTicket.n_tag
                ? tagHoursMap[updatedTicket.n_tag] || 0
                : 0,
            }
          : t
      )
    );
  }
}}

  const saveUserSettings = async (newConfig: ColumnConfig[]) => {
    setColumnOrder(newConfig);

    if (currentUserId) {
      await supabase
        .from('profili')
        .update({ all_ticket_settings_colonne: newConfig })
        .eq('id', currentUserId);
    }
  };

  const toggleColumn = (id: string) => {
    const newConfig = columnOrder.map((col) =>
      col.id === id ? { ...col, visible: !col.visible } : col
    );
    saveUserSettings(normalizeColumns(newConfig));
  };

  const togglePinColumn = (id: string) => {
    const updated = columnOrder.map((col) =>
      col.id === id ? { ...col, pinned: !col.pinned } : col
    );
    saveUserSettings(normalizeColumns(updated));
  };

  const formatDateOnly = (value?: string | null) => {
    if (!value) return '-';
    return value.slice(0, 10).split('-').reverse().join('/');
  };

  const filteredTickets = useMemo(() => {
    let data = tickets.filter((t) => {
      const matchesSearch =
        t.titolo?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        t.n_tag?.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesCliente = selectedCliente === '' || String(t.cliente_id) === selectedCliente;
      const matchesAssegnatario =
        selectedAssegnatario === '' || String(t.assignee) === selectedAssegnatario;

      const matchesStato =
        selectedStato === '' ? t.stato !== 'Completato' : t.stato === selectedStato;

      const matchesSprint = selectedSprint === '' || t.sprint === selectedSprint;
      const matchesAttivita = selectedAttivita === '' || t.tipo_di_attivita === selectedAttivita;
      const matchesAttenzione =
        !filterAttenzioneBusiness || t.stato === 'Attenzione Business';
      // INC figlio da aprire: INC padre (n_tag) presente ma figlio ancora vuoto.
      const matchesIncFiglioMancante =
        !filterIncFiglioMancante ||
        (!!t.n_tag?.trim() && !t.inc_figlio?.trim());
      const matchesRicorsivo =
        selectedRicorsivo === ''
          ? true
          : selectedRicorsivo === 'si'
          ? !!t.ricorsivo
          : !t.ricorsivo;
      return (
        matchesSearch &&
        matchesCliente &&
        matchesAssegnatario &&
        matchesStato &&
        matchesSprint &&
        matchesAttivita &&
        matchesRicorsivo  &&
        matchesIncFiglioMancante &&
        matchesAttenzione
      );
    });

    if (sortConfig.key) {
      const key = sortConfig.key;

      data = [...data].sort((a, b) => {
        let aVal: any;
        let bVal: any;

        switch (key) {
          case 'progress':
            aVal = Number(a.percentuale_avanzamento) || 0;
            bVal = Number(b.percentuale_avanzamento) || 0;
            break;
          case 'cliente':
            aVal = a.clienti?.nome?.toLowerCase() || '';
            bVal = b.clienti?.nome?.toLowerCase() || '';
            break;
          case 'assignee':
            aVal = a.profili?.nome_completo?.toLowerCase() || '';
            bVal = b.profili?.nome_completo?.toLowerCase() || '';
            break;
          default:
            aVal = (a as any)[key];
            bVal = (b as any)[key];
        }

        if (aVal === bVal) return 0;
        if (aVal == null) return 1;
        if (bVal == null) return -1;

        const modifier = sortConfig.direction === 'asc' ? 1 : -1;

        if (typeof aVal === 'number' && typeof bVal === 'number') {
          return (aVal - bVal) * modifier;
        }

        return (
          String(aVal).localeCompare(String(bVal), undefined, {
            numeric: true,
            sensitivity: 'base',
          }) * modifier
        );
      });
    }

    return data;
  }, [
    tickets,
    searchTerm,
    selectedCliente,
    selectedAssegnatario,
    selectedSprint,
    selectedAttivita,
    selectedStato,
    selectedRicorsivo,
    filterAttenzioneBusiness,
    filterIncFiglioMancante,
    sortConfig,
  ]);

  const getUrl = (url: string) => (url.startsWith('http') ? url : `https://${url}`);

  const visibleColumns = columnOrder.filter((c) => c.visible);

  const pinnedOffsets = useMemo(() => {
    let offset = 0;
    const result: Record<string, number> = {};

    for (const col of visibleColumns) {
      if (col.pinned) {
        result[col.id] = offset;
        offset += getColWidthValue(col.id);
      }
    }

    return result;
  }, [visibleColumns]);

  const getStickyStyles = (col: ColumnConfig, isHeader = false) => {
    if (!col.pinned) return {};

    return {
      position: 'sticky' as const,
      left: `${pinnedOffsets[col.id] || 0}px`,
      zIndex: isHeader ? 30 : 20,
      backgroundColor: isHeader ? 'var(--ui-sunken)' : 'var(--ui-card)',
      boxShadow: '1px 0 0 var(--border)',
    };
  };

  const resetFilters = () => {
    setSearchTerm('');
    setSelectedCliente('');
    setSelectedAssegnatario('');
    setSelectedStato('');
    setSelectedSprint('');
    setSelectedAttivita('');
    setFilterAttenzioneBusiness(false);
    setFilterIncFiglioMancante(false);
    setSelectedRicorsivo('');
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (!over || active.id === over.id) return;

    const oldIndex = columnOrder.findIndex((col) => col.id === active.id);
    const newIndex = columnOrder.findIndex((col) => col.id === over.id);

    if (oldIndex === -1 || newIndex === -1) return;

    const activeCol = columnOrder[oldIndex];
    const overCol = columnOrder[newIndex];

    if (activeCol.pinned !== overCol.pinned) return;

    const reordered = arrayMove(columnOrder, oldIndex, newIndex);
    saveUserSettings(reordered);
  };

  if (loading) {
    return (
      <AppPage
        title="Incident"
        subtitle="Caricamento degli incident…"
        maxWidth="full"
      >
        <AppCard className="flex min-h-[420px] flex-col items-center justify-center">
          <div className="mb-4 h-10 w-10 animate-spin rounded-full border-[3px] border-slate-100 border-t-blue-600" />
          <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400">
            Inizializzazione Sistema
          </span>
        </AppCard>
      </AppPage>
    );
  }

  if (error) {
    return (
      <AppPage title="Incident" subtitle="Non è stato possibile caricare i dati. Ricarica la pagina per riprovare." maxWidth="full">
        <AppCard className="text-sm font-semibold text-red-600">Errore: {error}</AppCard>
      </AppPage>
    );
  }

  return (
    <AppPage
      title="Incident"
      subtitle={`${filteredTickets.length} ${filteredTickets.length === 1 ? "risultato" : "risultati"}`}
      maxWidth="full"
      actions={
        <>
          <button
            type="button"
            className="ui-btn ui-btn-sm ui-btn-ghost"
            onClick={() => setShowExport(true)}
            title="Scarica in Excel gli incident filtrati"
          >
            <Download size={14} aria-hidden="true" />
            Excel
          </button>
          <button
            type="button"
            className={`ui-btn ui-btn-sm ${showConfig ? 'ui-btn-ink' : 'ui-btn-ghost'}`}
            aria-pressed={showConfig}
            onClick={() => setShowConfig(!showConfig)}
          >
            <Settings2 size={14} aria-hidden="true" />
            Colonne
          </button>
        </>
      }
    >
      <div className="ui-toolbar mb-5" role="toolbar" aria-label="Filtri">
        <label className="ui-pill-field">
          <Search size={15} className="text-[var(--ui-fg-2)]" aria-hidden="true" />
          <input
            type="search"
            placeholder="Titolo, TAG, cliente"
            aria-label="Cerca"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </label>

        <label className="ui-pill-field">
          <span>Cliente</span>
          <select value={selectedCliente} onChange={(e) => setSelectedCliente(e.target.value)}>
            <option value="">Tutti</option>
            {listaClienti.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>

        <label className="ui-pill-field">
          <span>Sprint</span>
          <select value={selectedSprint} onChange={(e) => setSelectedSprint(e.target.value)}>
            <option value="">Tutti</option>
            {SPRINT_LIST.filter((s) => s !== 'Opex').map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        <label className="ui-pill-field">
          <span>Stato</span>
          <select value={selectedStato} onChange={(e) => setSelectedStato(e.target.value)}>
            <option value="">Tutti</option>
            {STATO_TICKET_LIST.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        <label className="ui-pill-field">
          <span>Assegnatario</span>
          <select
            value={selectedAssegnatario}
            onChange={(e) => setSelectedAssegnatario(e.target.value)}
          >
            <option value="">Tutti</option>
            {listaAssegnatari.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nome_completo}
              </option>
            ))}
          </select>
        </label>

        <div className="ui-seg" role="group" aria-label="Ricorsivo">
          {(
            [
              ['', 'Ricorsivi: tutti'],
              ['si', 'Sì'],
              ['no', 'No'],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v || 'tutti'}
              type="button"
              aria-pressed={selectedRicorsivo === v}
              onClick={() => setSelectedRicorsivo(v)}
            >
              {l}
            </button>
          ))}
        </div>

        <button
          type="button"
          aria-pressed={filterAttenzioneBusiness}
          onClick={() => setFilterAttenzioneBusiness(!filterAttenzioneBusiness)}
          className={`ui-btn ui-btn-sm ${
            filterAttenzioneBusiness ? 'ui-btn-danger-solid' : 'ui-btn-ghost'
          }`}
        >
          <AlertTriangle size={14} aria-hidden="true" />
          Attenzione Business
        </button>

        <button
          type="button"
          aria-pressed={filterIncFiglioMancante}
          onClick={() => setFilterIncFiglioMancante(!filterIncFiglioMancante)}
          className={`ui-btn ui-btn-sm ${filterIncFiglioMancante ? 'ui-btn-ink' : 'ui-btn-ghost'}`}
          title="Incident con INC padre presente ma N° INC (figlio) ancora vuoto"
        >
          <ExternalLink size={14} aria-hidden="true" />
          INC figlio da aprire
        </button>

        {(searchTerm ||
          selectedCliente ||
          selectedAssegnatario ||
          selectedSprint ||
          selectedAttivita ||
          selectedStato ||
          selectedRicorsivo ||
          filterAttenzioneBusiness ||
          filterIncFiglioMancante) && (
          <button type="button" className="ui-link-arrow" onClick={resetFilters}>
            <FilterX size={14} aria-hidden="true" />
            Azzera filtri
          </button>
        )}
      </div>

      {showConfig && (
        <div className="mb-8 animate-in fade-in slide-in-from-top-2">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={columnOrder.map((col) => col.id)}
              strategy={verticalListSortingStrategy}
            >
              <AppCard className="grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-6">
                {columnOrder.map((col) => (
                  <SortableColumnItem
                    key={col.id}
                    col={col}
                    onToggleColumn={toggleColumn}
                    onTogglePinColumn={togglePinColumn}
                  />
                ))}
              </AppCard>
            </SortableContext>
          </DndContext>
        </div>
      )}

      <AppCard padded={false} className="overflow-hidden">
          <div className="ui-table-wrap">
            <table className="ui-table ui-table-edit">
              <thead>
                <tr>
                  {visibleColumns.map((col) => (
                    <th
                      key={col.id}
                      onClick={() => handleSort(col.id)}
                      style={getStickyStyles(col, true)}
                      aria-sort={
                        sortConfig.key === col.id
                          ? sortConfig.direction === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : undefined
                      }
                      className={`ui-th-sort ${getColWidthClass(col.id)} ${col.pinned ? 'sticky' : ''}`}
                    >
                      <div className="flex items-center gap-1">
                        {col.label}
                        {col.pinned && <Pin size={11} className="text-[var(--ui-meta-honey)]" />}
                        {sortConfig.key === col.id &&
                          (sortConfig.direction === 'asc' ? (
                            <ChevronRight size={12} className="rotate-90" />
                          ) : (
                            <ChevronRight size={12} className="-rotate-90" />
                          ))}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {filteredTickets.map((t) => (
                  <tr key={t.id} className="group">
                    {visibleColumns.map((col) => (
                      <td
                        key={col.id}
                        style={getStickyStyles(col)}
                        className={col.pinned ? 'sticky' : undefined}
                      >
                        {col.id === 'titolo' && (
                          <input
                            className="ui-cell-input ui-cell-title min-w-[260px]"
                            aria-label="Titolo"
                            value={t.titolo || ''}
                            onChange={(e) => handleUpdate(t.id, 'titolo', e.target.value)}
                          />
                        )}
                        {col.id === 'numero_ore' && (
                          <span className="ui-meta text-[12px]">
                            {(t.numero_ore || 0).toLocaleString('it-IT', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        )}
                        {col.id === 'tipo_di_attivita' && (
                          <select
                            className="ui-cell-select"
                            value={t.tipo_di_attivita || ''}
                            onChange={(e) =>
                              handleUpdate(t.id, 'tipo_di_attivita', e.target.value)
                            }
                          >
                            <option value="">Seleziona...</option>
                            {/* Includiamo il valore dal DB (es. "Incident") anche se
                                non è tra le opzioni standard, così la colonna lo mostra. */}
                            {(t.tipo_di_attivita &&
                            !ATTIVITA_LIST.includes(t.tipo_di_attivita as any)
                              ? [t.tipo_di_attivita, ...ATTIVITA_LIST]
                              : ATTIVITA_LIST
                            ).map((a) => (
                              <option key={a} value={a as string}>
                                {a}
                              </option>
                            ))}
                          </select>
                        )}

                        {col.id === 'sprint' && (
                          <select
                            className="ui-cell-select"
                            value={t.sprint || ''}
                            onChange={(e) => handleUpdate(t.id, 'sprint', e.target.value)}
                          >
                            <option value="">-</option>
                            {SPRINT_LIST.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        )}

                        {col.id === 'stato' && (
                          <select
                            className="ui-cell-select ui-cell-pill"
                            aria-label="Stato"
                            data-tone={tonoStato(t.stato)}
                            value={t.stato || ''}
                            onChange={(e) => handleUpdate(t.id, 'stato', e.target.value)}
                          >
                            {STATO_TICKET_LIST.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        )}

                        {col.id === 'n_tag' && (
                          <span className="ui-cell-tag">
                            <Link
                              href={`/ticket/${t.id}`}
                              className="ui-cell-tag-link"
                              title="Apri il ticket"
                            >
                              {t.n_tag || 'Senza TAG'}
                            </Link>
                            {t.link_tag && (
                              <a
                                href={getUrl(t.link_tag)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ui-cell-sn"
                                title="Apri in ServiceNow"
                                aria-label={`Apri ${t.n_tag || 'il ticket'} in ServiceNow (nuova scheda)`}
                              >
                                <ExternalLink size={13} aria-hidden="true" />
                              </a>
                            )}
                          </span>
                        )}

                        {col.id === 'inc_figlio' && (
                          <div className="flex items-center gap-1.5">
                            <input
                              className="ui-cell-input ui-meta min-w-[110px]"
                              aria-label="N° INC figlio"
                              value={t.inc_figlio || ''}
                              placeholder="—"
                              onChange={(e) =>
                                handleUpdate(t.id, 'inc_figlio', e.target.value)
                              }
                            />
                            {t.inc_figlio_link && (
                              <a
                                href={getUrl(t.inc_figlio_link)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ui-cell-sn shrink-0"
                                title="Apri INC figlio in ServiceNow"
                              >
                                <ExternalLink size={13} />
                              </a>
                            )}
                          </div>
                        )}

                        {col.id === 'applicativo' && (
                          <div className="min-w-[220px]">
                            <div className="flex flex-wrap gap-1">
                              {APPLICATIVI_LIST.map((app) => {
                                const selected = (t.applicativo || []).includes(app);

                                return (
                                  <button
                                    key={app}
                                    type="button"
                                    onClick={() => {
                                      const current = t.applicativo || [];
                                      const next = selected
                                        ? current.filter((item) => item !== app)
                                        : [...current, app];

                                      handleUpdate(t.id, 'applicativo', next);
                                    }}
                                    aria-pressed={selected}
                                    className="ui-chip-toggle"
                                  >
                                    {app}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {col.id === 'numero_storia' && (
                          <input
                            className="ui-cell-input ui-meta w-24"
                            aria-label="Story ID"
                            value={t.numero_storia || ''}
                            onChange={(e) =>
                              handleUpdate(t.id, 'numero_storia', e.target.value)
                            }
                          />
                        )}
                        {col.id === 'ricorsivo' && (
                          <button
                            type="button"
                            onClick={() => handleUpdate(t.id, 'ricorsivo', !t.ricorsivo)}
                            aria-pressed={!!t.ricorsivo}
                            className="ui-chip-toggle"
                            title={t.ricorsivo ? 'Ricorsivo: Sì' : 'Ricorsivo: No'}
                          >
                            <Repeat2 size={12} />
                            {t.ricorsivo ? 'Sì' : 'No'}
                          </button>
                        )}
                        {col.id === 'progress' && (
                          <div className="ui-cell-progress">
                            <div className="relative">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                className="ui-cell-input ui-cell-num"
                                aria-label="Avanzamento in percentuale"
                                value={t.percentuale_avanzamento ?? 0}
                                onChange={(e) => {
                                  const val = Math.min(
                                    100,
                                    Math.max(0, parseInt(e.target.value) || 0)
                                  );
                                  setTickets((prev) =>
                                    prev.map((tick) =>
                                      tick.id === t.id
                                        ? { ...tick, percentuale_avanzamento: val }
                                        : tick
                                    )
                                  );
                                }}
                                onBlur={(e) => {
                                  const val = Math.min(
                                    100,
                                    Math.max(0, parseInt(e.target.value) || 0)
                                  );
                                  handleUpdate(t.id, 'percentuale_avanzamento', val);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    const val = Math.min(
                                      100,
                                      Math.max(
                                        0,
                                        parseInt((e.target as HTMLInputElement).value) || 0
                                      )
                                    );
                                    handleUpdate(t.id, 'percentuale_avanzamento', val);
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                              />
                              <span className="absolute -right-3 top-1/2 -translate-y-1/2 ui-meta text-[11px] text-[var(--ui-fg-2)]">
                                %
                              </span>
                            </div>

                            <div className="ui-cell-bar">
                              <div
                                style={{ width: `${t.percentuale_avanzamento || 0}%` }}
                              />
                            </div>
                          </div>
                        )}

                        {col.id === 'assignee' && (
                          <select
                            className="ui-cell-select"
                            value={t.assignee || ''}
                            onChange={(e) => handleUpdate(t.id, 'assignee', e.target.value)}
                          >
                            <option value="">Nessuno</option>
                            {listaAssegnatari.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.nome_completo}
                              </option>
                            ))}
                          </select>
                        )}

                        {col.id === 'cliente' && (
                          <select
                            className="ui-cell-select"
                            value={t.cliente_id || ''}
                            onChange={(e) => handleUpdate(t.id, 'cliente_id', e.target.value)}
                          >
                            <option value="">Nessuno</option>
                            {listaClienti.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.nome}
                              </option>
                            ))}
                          </select>
                        )}

                        {col.id === 'priorita' && (
                          <select
                            className="ui-cell-select ui-cell-pill"
                            aria-label="Priorità"
                            data-tone={
                              t.priorita === 'Alta'
                                ? 'danger'
                                : t.priorita === 'Media'
                                ? 'warn'
                                : t.priorita === 'Bassa'
                                ? 'ok'
                                : 'idle'
                            }
                            value={t.priorita || ''}
                            onChange={(e) => handleUpdate(t.id, 'priorita', e.target.value)}
                          >
                            <option value="">-</option>
                            {PRIORITA_LIST.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                        )}

                        {col.id === 'ultimo_ping' &&
                          (() => {
                            const pingDate = t.ultimo_ping ? new Date(t.ultimo_ping) : null;
                            const fifteenDaysAgo = new Date();
                            fifteenDaysAgo.setDate(fifteenDaysAgo.getDate() - 15);

                            const isStale = pingDate && pingDate < fifteenDaysAgo;

                            return (
                              <span
                                className="ui-meta ui-cell-ping"
                                data-stale={isStale ? 'true' : undefined}
                                title={isStale ? 'Ultimo ping oltre 15 giorni fa' : undefined}
                              >
                                {pingDate
                                  ? pingDate.toLocaleDateString('it-IT', {
                                      day: '2-digit',
                                      month: '2-digit',
                                      year: '2-digit',
                                    })
                                  : '-'}
                              </span>
                            );
                          })()}

                        {col.id === 'rilascio_in_collaudo' && (
                          <div className="relative flex items-center gap-2 group">
                            <input
                              type="date"
                              className="ui-cell-input ui-cell-date"
                              data-ok={t.rilascio_collaudo_eseguito ? 'true' : undefined}
                              value={t.rilascio_in_collaudo || ''}
                              onChange={(e) =>
                                handleUpdate(t.id, 'rilascio_in_collaudo', e.target.value)
                              }
                            />

                            <label className="ui-cell-check">
                              <input
                                type="checkbox"
                                checked={!!t.rilascio_collaudo_eseguito}
                                onChange={(e) =>
                                  handleUpdate(
                                    t.id,
                                    'rilascio_collaudo_eseguito',
                                    e.target.checked
                                  )
                                }
                                className="h-3.5 w-3.5"
                              />
                              OK
                            </label>

                            {t.rilascio_in_collaudo && (
                              <button
                                onClick={() => handleUpdate(t.id, 'rilascio_in_collaudo', null)}
                                className="ui-cell-clear"
                                title="Cancella data"
                              >
                                <FilterX size={12} />
                              </button>
                            )}
                          </div>
                        )}

                        {col.id === 'rilascio_in_produzione' && (
                          <div className="relative flex items-center gap-2 group">
                            <input
                              type="date"
                              className="ui-cell-input ui-cell-date"
                              data-ok={t.rilascio_produzione_eseguito ? 'true' : undefined}
                              value={t.rilascio_in_produzione || ''}
                              onChange={(e) =>
                                handleUpdate(t.id, 'rilascio_in_produzione', e.target.value)
                              }
                            />

                            <label className="ui-cell-check">
                              <input
                                type="checkbox"
                                checked={!!t.rilascio_produzione_eseguito}
                                onChange={(e) =>
                                  handleUpdate(
                                    t.id,
                                    'rilascio_produzione_eseguito',
                                    e.target.checked
                                  )
                                }
                                className="h-3.5 w-3.5"
                              />
                              OK
                            </label>

                            {t.rilascio_in_produzione && (
                              <button
                                onClick={() => handleUpdate(t.id, 'rilascio_in_produzione', null)}
                                className="ui-cell-clear"
                                title="Cancella data"
                              >
                                <FilterX size={12} />
                              </button>
                            )}
                          </div>
                        )}

                        {col.id === 'data_chiusura_attivita' && (
                          <div className="relative flex items-center group">
                            <input
                              type="date"
                              className="ui-cell-input ui-cell-date"
                              value={t.data_chiusura_attivita || ''}
                              onChange={(e) =>
                                handleUpdate(t.id, 'data_chiusura_attivita', e.target.value)
                              }
                            />
                            {t.data_chiusura_attivita && (
                              <button
                                onClick={() =>
                                  handleUpdate(t.id, 'data_chiusura_attivita', null)
                                }
                                className="ui-cell-clear ml-1"
                                title="Cancella data"
                              >
                                <FilterX size={12} />
                              </button>
                            )}
                          </div>
                        )}

                        {col.id === 'data_apertura_attivita' && (
                          <span className="ui-meta text-[12px]">
                            {formatDateOnly(t.creato_at)}
                          </span>
                        )}
                      </td>
                    ))}

                  </tr>
                ))}
              </tbody>
            </table>

            {filteredTickets.length === 0 && (
              <div className="ui-empty">
                Nessun incident trovato con i filtri selezionati.
              </div>
            )}
          </div>
      </AppCard>

      {showExport && (
        <ExcelExportDialog
          columns={columnOrder.map((c) => ({ id: c.id, label: c.label }))}
          tickets={filteredTickets}
          filenameBase="incident"
          sheetName="Incident"
          defaultSelected={visibleColumns.map((c) => c.id)}
          onClose={() => setShowExport(false)}
        />
      )}
    </AppPage>
  );
}