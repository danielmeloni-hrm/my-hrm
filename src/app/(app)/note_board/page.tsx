"use client";

import PageHeader from "@/components/ui/PageHeader";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase";
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  closestCenter,
  pointerWithin,
  useDroppable,
  DragOverlay,
  type CollisionDetection,
} from "@dnd-kit/core";

import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";

import { CSS } from "@dnd-kit/utilities";
import {
  AtSign,
  CheckSquare,
  Cloud,
  FileText,
  Pin,
  Plus,
  Search,
  Square,
  Trash2,
  FolderPlus,
  Users,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  GripVertical,
  Pencil,
  X,
} from "lucide-react";
import { sendNotePingNotification } from "@/lib/ticket-notifications";
import {
  aggiornamentiDaRiga,
  isTicketStartLine,
  normalizzaTesto,
  notaDelBlocco,
  parseRigaTask,
  rimuoviSegmentiIgnorati,
} from "@/lib/task-manager";
import { toast } from "@/lib/toast";
import { confirmDialog } from "@/lib/dialogs";
import { useRealtimeTable } from "@/hooks/useRealtimeTable";
import TaskManagerHelp from "@/components/notes/TaskManagerHelp";

const supabase = createClient();

interface TicketRecord {
  id: string;
  cliente_id?: string | null;
  n_tag: string;
  cliente: string;
  titolo: string;
  in_lavorazione_ora: boolean;
  numero_priorita?: number | null;
  rilascio_in_collaudo?: string | null;
  rilascio_in_produzione?: string | null;
  note?: string | null;
  percentuale_avanzamento?: number | null;
  stato?: string | null;
  priorita?: string | null;
  sprint?: string | null;
  tool?: string | null;
  tipo_di_attivita?: string | null;
  assignee?: string | null;
  link_tag?: string | null;
}

interface ClienteRecord {
  id: string;
  nome: string;
}

interface NoteGroup {
  id: string;
  name: string;
  sort_order: number;
  color: string;
}

type NoteType = "text" | "todo" | "taskmanager";

interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

type ShareMode = "private" | "shared_view" | "shared_edit";

const DEFAULT_GROUP_COLOR = "#3c3c3c";
const GROUP_COLOR_PRESETS = [
  "#3c3c3c",
  "#0e639c",
  "#5a3ea7",
  "#7a5c00",
  "#2f855a",
  "#b45309",
  "#be123c",
];

interface EditorNote {
  id: string;
  user_id: string;
  file_name: string;
  content: string;
  updated_at: string;
  note_type: NoteType;
  todo_items: TodoItem[];
  share_mode: ShareMode;
  shared_by_user_id?: string | null;
  shared_at?: string | null;
  is_pinned?: boolean;
  sort_order?: number | null;
  group_name?: string | null;
}

interface NotePinRecord {
  note_id: string;
  user_id: string;
}

interface TaskManagerMatch {
  lineIndex: number;
  rawLine: string;
  clientName: string | null;
  tag: string | null;
  title: string | null;
  note: string;
  stato?: string | null;
  percentuale_avanzamento?: number | null;
  rilascio_in_collaudo?: string | null;
  rilascio_in_produzione?: string | null;
  matchedTicket?: TicketRecord | null;
  queryField?: "n_tag" | "title" | null;
  queryValue?: string | null;
  valid: boolean;
  reason?: string;
  warning?: boolean;
  tagOnlyTicket?: TicketRecord | null;
  clienteMismatch?: boolean;
  inLavorazioneOggi?: boolean;
  avvisi?: string[];
}

// Lettura delle righe: vedi src/lib/task-manager.ts
const normalizeString = normalizzaTesto;
const stripIgnoredSegments = rimuoviSegmentiIgnorati;

/** Ticket caricati a blocchi: Supabase restituisce al massimo 1000 righe per richiesta. */
const TICKET_PAGE_SIZE = 1000;

function sortTabs(items: EditorNote[]) {
  return [...items].sort((a, b) => {
    const pinnedA = a.is_pinned ? 1 : 0;
    const pinnedB = b.is_pinned ? 1 : 0;

    if (pinnedA !== pinnedB) return pinnedB - pinnedA;

    const orderA = a.sort_order ?? 0;
    const orderB = b.sort_order ?? 0;

    if (orderA !== orderB) return orderA - orderB;

    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });
}

function SortableTabItem({
  note,
  children,
}: {
  note: EditorNote;
  isActive: boolean;
  children: (props: {
    attributes: any;
    listeners: any;
    isDragging: boolean;
  }) => React.ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: note.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.22 : 1,
    zIndex: isDragging ? 50 : undefined,
  };

  return (
    <div ref={setNodeRef} style={style}>
      {children({ attributes, listeners, isDragging })}
    </div>
  );
}

/**
 * Collision detection per la sidebar delle note.
 *
 * - Quando si trascina una NOTA: usa la posizione del puntatore e
 *   preferisce le note rispetto ai contenitori cartella, così il drop
 *   su una tab riordina e il drop sull'intestazione/area della cartella
 *   sposta la nota in quella cartella (anche se collassata).
 * - Quando si trascina una CARTELLA: considera solo le altre cartelle
 *   (id "group-sort:"), per un riordino affidabile.
 */
const noteBoardCollisionDetection: CollisionDetection = (args) => {
  const activeId = String(args.active.id);
  const isGroupDrag = activeId.startsWith("group-sort:");

  if (isGroupDrag) {
    const groupContainers = args.droppableContainers.filter((c) =>
      String(c.id).startsWith("group-sort:")
    );
    return closestCenter({ ...args, droppableContainers: groupContainers });
  }

  const pointerCollisions = pointerWithin(args);

  if (pointerCollisions.length > 0) {
    const noteHit = pointerCollisions.find((c) => {
      const id = String(c.id);
      return !id.startsWith("group:") && !id.startsWith("group-sort:");
    });

    if (noteHit) return [noteHit];

    // Solo contenitori cartella sotto il puntatore: preferisci il
    // droppable "group:<nome>" (quello gestito per lo spostamento)
    const groupHit = pointerCollisions.find((c) =>
      String(c.id).startsWith("group:")
    );

    return groupHit ? [groupHit] : pointerCollisions;
  }

  return closestCenter(args);
};

function SortableDroppableGroup({
  group,
  children,
}: {
  group: NoteGroup;
  children: (props: {
    isOver: boolean;
    attributes: any;
    listeners: any;
  }) => React.ReactNode;
}) {
  const sortable = useSortable({
    id: `group-sort:${group.id}`,
  });

  const droppable = useDroppable({
    id: `group:${group.name}`,
  });

  const setRefs = useCallback(
    (node: HTMLDivElement | null) => {
      sortable.setNodeRef(node);
      droppable.setNodeRef(node);
    },
    [sortable.setNodeRef, droppable.setNodeRef],
  );

  const style = {
    transform: CSS.Transform.toString(sortable.transform),
    transition: sortable.transition,
  };

  return (
    <div
      ref={setRefs}
      style={style}
      className={`border-b border-[var(--ui-divider)] transition-colors ${
        droppable.isOver ? "bg-[color-mix(in_srgb,var(--ui-link)_8%,transparent)]" : ""
      }`}
    >
      {children({
        isOver: droppable.isOver,
        attributes: sortable.attributes,
        listeners: sortable.listeners,
      })}
    </div>
  );
}

export default function SublimeLikeEditorPage() {
  const [noteUserSettings, setNoteUserSettings] = useState<
    Record<string, { group_name: string; sort_order: number | null }>
  >({});
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [userId, setUserId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [clienti, setClienti] = useState<ClienteRecord[]>([]);
  const [fixingClienteKey, setFixingClienteKey] = useState<string | null>(null);
  const [allTickets, setAllTickets] = useState<TicketRecord[]>([]);
  const [notes, setNotes] = useState<EditorNote[]>([]);
  const [noteGroups, setNoteGroups] = useState<NoteGroup[]>([]);
  const [activeNoteId, setActiveNoteId] = useState<string>("");
  const [search, setSearch] = useState("");
  const [saveStatus, setSaveStatus] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [cursorInfo, setCursorInfo] = useState({ line: 1, col: 1 });
  const [showPreview, setShowPreview] = useState(false);
  const [editorValue, setEditorValue] = useState("");
  const [pinnedNoteIds, setPinnedNoteIds] = useState<string[]>([]);

  // Menzioni @ nelle note testuali
  const [profiliUtenti, setProfiliUtenti] = useState<
    { id: string; nome: string }[]
  >([]);
  const [mentionState, setMentionState] = useState<{
    query: string;
    anchor: number;
  } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);

  const [taskMatches, setTaskMatches] = useState<TaskManagerMatch[]>([]);
  const [scanStatus, setScanStatus] = useState<
    "idle" | "scanning" | "done" | "error"
  >("idle");
  const [updateStatus, setUpdateStatus] = useState<
    "idle" | "updating" | "done" | "error"
  >("idle");

  const [newGroupName, setNewGroupName] = useState("");
  const [showNewGroup, setShowNewGroup] = useState(false);
  // Versione arrivata in tempo reale per la nota aperta mentre ci sono
  // modifiche non salvate: non la applichiamo da sola per non perdere il testo.
  const [pendingRemote, setPendingRemote] = useState<{
    noteId: string;
    content: string;
    updatedAt: string;
  } | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);

  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  // Colonna dei numeri di riga: scorre insieme all'editor.
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const syncGutterScroll = useCallback(
    (e: React.UIEvent<HTMLTextAreaElement>) => {
      if (gutterRef.current) {
        gutterRef.current.scrollTop = e.currentTarget.scrollTop;
      }
    },
    [],
  );
  const autosaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [shareLoadingId, setShareLoadingId] = useState<string | null>(null);
  const [showScanPanel, setShowScanPanel] = useState(false);
  const [hoveredNoteId, setHoveredNoteId] = useState<string | null>(null);
  const [editingGroup, setEditingGroup] = useState<NoteGroup | null>(null);
  const [editingGroupName, setEditingGroupName] = useState("");
  const [editingGroupColor, setEditingGroupColor] =
    useState(DEFAULT_GROUP_COLOR);
  const [groupEditError, setGroupEditError] = useState<string | null>(null);

  const notesWithUserPins = useMemo(() => {
    const pinnedSet = new Set(pinnedNoteIds);

    return notes.map((note) => {
      const personal = noteUserSettings[note.id];

      return {
        ...note,
        is_pinned: pinnedSet.has(note.id),
        group_name: personal?.group_name || note.group_name || "Generale",
        sort_order: personal?.sort_order ?? note.sort_order ?? null,
      };
    });
  }, [notes, pinnedNoteIds, noteUserSettings]);
  const loadNoteUserSettings = useCallback(async (uid: string) => {
    const { data, error } = await supabase
      .from("editor_note_user_settings")
      .select("note_id, group_name, sort_order")
      .eq("user_id", uid);

    if (error) {
      console.error("Errore caricamento settings note:", error);
      setNoteUserSettings({});
      return;
    }

    const map: Record<
      string,
      { group_name: string; sort_order: number | null }
    > = {};

    (data || []).forEach((row: any) => {
      map[row.note_id] = {
        group_name: row.group_name || "Generale",
        sort_order: row.sort_order ?? null,
      };
    });

    setNoteUserSettings(map);
  }, []);
  const matchStats = useMemo(() => {
    let matched = 0;
    let issues = 0;
    let noMatch = 0;

    taskMatches.forEach((m) => {
      if (!m.matchedTicket) {
        noMatch++;
      } else if (!m.valid) {
        issues++;
      } else {
        matched++;
      }
    });

    return { matched, issues, noMatch };
  }, [taskMatches]);

  const activeNote = useMemo(
    () => notesWithUserPins.find((n) => n.id === activeNoteId) || null,
    [notesWithUserPins, activeNoteId],
  );

  const draggedNote = useMemo(
    () => notesWithUserPins.find((n) => n.id === draggedNoteId) || null,
    [notesWithUserPins, draggedNoteId],
  );

  const currentEditorContent = useMemo(() => {
    if (!activeNote) return "";
    if (
      activeNote.note_type === "text" ||
      activeNote.note_type === "taskmanager"
    ) {
      return editorValue;
    }
    return activeNote.content || "";
  }, [activeNote, editorValue]);

  const isOwnerOfActiveNote = useMemo(() => {
    return Boolean(activeNote && activeNote.user_id === userId);
  }, [activeNote, userId]);

  const canReadActiveNote = useMemo(() => {
    if (!activeNote) return false;
    if (activeNote.user_id === userId) return true;
    return (
      activeNote.share_mode === "shared_view" ||
      activeNote.share_mode === "shared_edit"
    );
  }, [activeNote, userId]);

  const canEditActiveNote = useMemo(() => {
    if (!activeNote) return false;
    if (activeNote.user_id === userId) return true;
    return activeNote.share_mode === "shared_edit";
  }, [activeNote, userId]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return notesWithUserPins;
    return notesWithUserPins.filter(
      (note) =>
        note.file_name.toLowerCase().includes(q) ||
        (note.group_name || "Generale").toLowerCase().includes(q),
    );
  }, [notesWithUserPins, search]);

  const groupedNotes = useMemo(() => {
    return noteGroups.map((group) => {
      const groupItems = sortTabs(
        filteredNotes.filter(
          (note) =>
            (note.group_name || "Generale").trim() === group.name.trim(),
        ),
      );

      return [group.name, groupItems] as const;
    });
  }, [noteGroups, filteredNotes]);

  const lineNumbers = useMemo(() => {
    if (
      !activeNote ||
      (activeNote.note_type !== "text" &&
        activeNote.note_type !== "taskmanager")
    ) {
      return [1];
    }
    const totalLines = currentEditorContent.split("\n").length || 1;
    return Array.from({ length: totalLines }, (_, i) => i + 1);
  }, [activeNote, currentEditorContent]);

  const normalizeNote = (note: any): EditorNote => ({
    id: note.id,
    user_id: note.user_id,
    file_name: note.file_name,
    content: note.content || "",
    updated_at: note.updated_at,
    note_type:
      note.note_type === "todo"
        ? "todo"
        : note.note_type === "taskmanager"
          ? "taskmanager"
          : "text",
    todo_items: Array.isArray(note.todo_items) ? note.todo_items : [],
    share_mode:
      note.share_mode === "shared_view" || note.share_mode === "shared_edit"
        ? note.share_mode
        : note.is_shared
          ? "shared_view"
          : "private",
    shared_by_user_id: note.shared_by_user_id ?? null,
    shared_at: note.shared_at ?? null,
    is_pinned: false,
    sort_order: typeof note.sort_order === "number" ? note.sort_order : null,
    group_name: note.group_name ?? "Generale",
  });

  const canManageNote = useCallback(
    (note: EditorNote) => note.user_id === userId,
    [userId],
  );

  const getNoteOwnershipIconClass = useCallback(
    (note: EditorNote) => {
      if (note.user_id === userId) return "text-[var(--ui-link)]";
      if (note.share_mode === "shared_edit") return "text-[var(--st-ok)]";
      if (note.share_mode === "shared_view") return "text-[var(--ui-meta-honey)]";
      return "text-[var(--ui-fg)]/45";
    },
    [userId],
  );

  function getNextShareMode(current?: ShareMode): ShareMode {
    if (!current || current === "private") return "shared_view";
    if (current === "shared_view") return "shared_edit";
    return "private";
  }

  const getCreateTicketTooltip = useCallback((match: TaskManagerMatch) => {
    if (match.matchedTicket) return "Ticket già esistente";
    return "Crea ticket";
  }, []);

  const canCreateTicketFromMatch = useCallback((match: TaskManagerMatch) => {
    return !match.matchedTicket;
  }, []);

  const loadPinnedNotes = useCallback(async (uid: string) => {
    try {
      const { data, error } = await supabase
        .from("editor_note_pins")
        .select("note_id, user_id")
        .eq("user_id", uid);

      if (error) {
        console.error("Errore caricamento pin:", error);
        setPinnedNoteIds([]);
        return;
      }

      setPinnedNoteIds((data || []).map((row: NotePinRecord) => row.note_id));
    } catch (err) {
      console.error("Errore loadPinnedNotes:", err);
      setPinnedNoteIds([]);
    }
  }, []);

  const saveNotesOrder = useCallback(async (orderedNotes: EditorNote[]) => {
    try {
      const updates = orderedNotes.map((note, index) => ({
        id: note.id,
        sort_order: index,
      }));

      for (const item of updates) {
        const { error } = await supabase
          .from("editor_notes")
          .update({ sort_order: item.sort_order })
          .eq("id", item.id);

        if (error) {
          console.error("Errore update sort_order:", error);
        }
      }
    } catch (err) {
      console.error("Errore saveNotesOrder:", err);
    }
  }, []);

  const loadGroups = useCallback(async (uid: string) => {
    try {
      const { data, error } = await supabase
        .from("editor_note_groups")
        .select("id, name, sort_order, color")
        .eq("user_id", uid)
        .order("sort_order", { ascending: true });

      if (error) {
        console.error("Errore caricamento gruppi:", error);
        setNoteGroups([]);
        return;
      }

      const loadedGroups: NoteGroup[] = (data || []).map((g: any) => ({
        id: g.id,
        name: String(g.name || "").trim(),
        sort_order: typeof g.sort_order === "number" ? g.sort_order : 0,
        color:
          typeof g.color === "string" && g.color.trim()
            ? g.color
            : DEFAULT_GROUP_COLOR,
      }));

      const hasGenerale = loadedGroups.some(
        (g) => g.name.trim().toLowerCase() === "generale",
      );

      if (!hasGenerale) {
        const { data: created, error: createError } = await supabase
          .from("editor_note_groups")
          .insert({
            user_id: uid,
            name: "Generale",
            sort_order: loadedGroups.length,
            color: DEFAULT_GROUP_COLOR,
          })
          .select("id, name, sort_order, color")
          .single();

        if (!createError && created) {
          loadedGroups.push({
            id: created.id,
            name: created.name,
            sort_order: created.sort_order ?? loadedGroups.length,
            color: created.color || DEFAULT_GROUP_COLOR,
          });
        }
      }

      loadedGroups.sort((a, b) => a.sort_order - b.sort_order);
      setNoteGroups(loadedGroups);
      setCollapsedGroups((prev) => {
        const next = { ...prev };
        loadedGroups.forEach((group) => {
          if (next[group.name] === undefined) next[group.name] = true;
        });
        return next;
      });
    } catch (err) {
      console.error("Errore loadGroups:", err);
      setNoteGroups([]);
    }
  }, []);

  const createNote = useCallback(
    async (
      uid: string,
      fileName?: string,
      type: NoteType = "text",
      groupName: string = "Generale",
    ): Promise<EditorNote | null> => {
      const rawName =
        fileName?.trim() ||
        `${type === "todo" ? "todo" : type === "taskmanager" ? "taskmanager" : "note"}-${Date.now()}`;

      const finalName = rawName.trim() || "untitled";

      try {
        setSaveStatus("saving");

        const { data, error } = await supabase
          .from("editor_notes")
          .insert({
            user_id: uid,
            file_name: finalName,
            content: "",
            note_type: type,
            todo_items: [],
            updated_at: new Date().toISOString(),
            share_mode: "private",
            shared_by_user_id: null,
            shared_at: null,
          })
          .select()
          .single();

        if (error) {
          console.error("Errore creazione nota:", error);
          setSaveStatus("error");
          return null;
        }

        await supabase.from("editor_note_user_settings").upsert(
          {
            user_id: uid,
            note_id: data.id,
            group_name: groupName,
            sort_order: 0,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,note_id" },
        );

        setSaveStatus("saved");
        return {
          ...normalizeNote(data),
          group_name: groupName,
          sort_order: 0,
        };
      } catch (err) {
        console.error("Errore createNote:", err);
        setSaveStatus("error");
        return null;
      }
    },
    [],
  );

  const loadNotes = useCallback(
    async (uid: string) => {
      try {
        const { data, error } = await supabase
          .from("editor_notes")
          .select("*")
          .in("share_mode", ["private", "shared_view", "shared_edit"]);

        if (error) {
          console.error("Errore caricamento note:", {
            message: error.message,
            details: error.details,
            hint: error.hint,
            code: error.code,
          });
          setNotes([]);
          return;
        }

        const visibleNotes = sortTabs(
          (data || []).filter(
            (note) =>
              note.user_id === uid ||
              note.share_mode === "shared_view" ||
              note.share_mode === "shared_edit",
          ),
        );

        const loadedNotes = visibleNotes.map(normalizeNote);
        setNotes(loadedNotes);

        if (loadedNotes.length > 0) {
          setActiveNoteId(loadedNotes[0].id);
        } else {
          const created = await createNote(
            uid,
            `untitled-${Date.now()}.txt`,
            "text",
            "Generale",
          );
          if (created) {
            setNotes([created]);
            setActiveNoteId(created.id);
          }
        }
      } catch (err) {
        console.error("Errore loadNotes:", err);
        setNotes([]);
      }
    },
    [createNote],
  );

  const fetchTickets = useCallback(async () => {
    try {
      const data: any[] = [];

      for (let from = 0; ; from += TICKET_PAGE_SIZE) {
        const { data: pagina, error } = await supabase
          .from("ticket")
          .select(
            `
            id,
            cliente_id,
            n_tag,
            titolo,
            in_lavorazione_ora,
            numero_priorita,
            rilascio_in_collaudo,
            rilascio_in_produzione,
            note,
            percentuale_avanzamento,
            stato,
            sprint,
            clienti ( nome )
          `,
          )
          .order("n_tag", { ascending: false })
          .order("id", { ascending: true })
          .range(from, from + TICKET_PAGE_SIZE - 1);

        if (error) {
          console.error("Errore caricamento ticket:", error.message, error);
          return;
        }

        const righe = pagina ?? [];
        data.push(...righe);
        if (righe.length < TICKET_PAGE_SIZE) break;
      }

      {
        const formatted: TicketRecord[] = data.map((t: any) => ({
          id: t.id,
          cliente_id: t.cliente_id ?? null,
          n_tag: String(t.n_tag || "").trim(),
          titolo: String(t.titolo || "").trim(),
          in_lavorazione_ora: Boolean(t.in_lavorazione_ora),
          numero_priorita: t.numero_priorita ?? null,
          rilascio_in_collaudo: t.rilascio_in_collaudo ?? null,
          rilascio_in_produzione: t.rilascio_in_produzione ?? null,
          note: t.note ?? null,
          percentuale_avanzamento: t.percentuale_avanzamento ?? null,
          stato: t.stato ?? null,
          sprint: t.sprint ?? null,
          cliente: t.clienti ? String(t.clienti.nome || "").trim() : "",
        }));

        setAllTickets(formatted);
      }
    } catch (err) {
      console.error("Errore fetch ticket:", err);
    }
  }, []);

  const fetchClienti = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("clienti")
        .select("id, nome")
        .order("nome", { ascending: true });

      if (error) {
        console.error("Errore caricamento clienti:", error);
        return;
      }

      setClienti(
        (data || []).map((c: any) => ({
          id: c.id,
          nome: String(c.nome || "").trim(),
        })),
      );
    } catch (err) {
      console.error("Errore fetchClienti:", err);
    }
  }, []);

  const persistNote = useCallback(
    async (noteId: string, patch: Partial<EditorNote>) => {
      try {
        setSaveStatus("saving");

        const now = new Date().toISOString();
        const payload: any = { updated_at: now };

        if (patch.content !== undefined) payload.content = patch.content;
        if (patch.file_name !== undefined) payload.file_name = patch.file_name;
        if (patch.note_type !== undefined) payload.note_type = patch.note_type;
        if (patch.todo_items !== undefined)
          payload.todo_items = patch.todo_items;
        if (patch.share_mode !== undefined)
          payload.share_mode = patch.share_mode;
        if (patch.shared_by_user_id !== undefined)
          payload.shared_by_user_id = patch.shared_by_user_id;
        if (patch.shared_at !== undefined) payload.shared_at = patch.shared_at;

        const noteToUpdate = notes.find((n) => n.id === noteId);

        if (!noteToUpdate) {
          setSaveStatus("error");
          return false;
        }

        const isOwner = noteToUpdate.user_id === userId;
        const isSharedEdit = noteToUpdate.share_mode === "shared_edit";

        if (!isOwner) {
          if (!isSharedEdit) {
            setSaveStatus("error");
            return false;
          }

          const allowedNonOwnerKeys = ["content", "todo_items", "updated_at"];
          const invalidKey = Object.keys(payload).find(
            (key) => !allowedNonOwnerKeys.includes(key),
          );

          if (invalidKey) {
            console.error("Campo non modificabile da non-owner:", invalidKey);
            setSaveStatus("error");
            return false;
          }

          const { data, error } = await supabase.rpc(
            "update_shared_edit_editor_note",
            {
              p_note_id: noteId,
              p_content: payload.content ?? null,
              p_todo_items: payload.todo_items ?? null,
            },
          );

          if (error) {
            console.error("Errore salvataggio nota condivisa:", error);
            setSaveStatus("error");
            return false;
          }

          const updatedNote = data ? normalizeNote(data) : null;

          setNotes((prev) =>
            prev.map((note) =>
              note.id === noteId
                ? {
                    ...note,
                    ...(updatedNote || patch),
                    updated_at: now,
                  }
                : note,
            ),
          );

          setSaveStatus("saved");
          return true;
        }

        const { data, error } = await supabase
          .from("editor_notes")
          .update(payload)
          .eq("id", noteId)
          .select()
          .single();

        if (error) {
          console.error("Errore salvataggio nota:", error);
          setSaveStatus("error");
          return false;
        }

        const updatedNote = data ? normalizeNote(data) : null;

        setNotes((prev) =>
          prev.map((note) =>
            note.id === noteId
              ? {
                  ...note,
                  ...(updatedNote || patch),
                  updated_at: now,
                }
              : note,
          ),
        );

        setSaveStatus("saved");
        return true;
      } catch (err) {
        console.error("Errore persistNote:", err);
        setSaveStatus("error");
        return false;
      }
    },
    [userId, notes],
  );
  const persistNoteUserSettings = useCallback(
    async (
      noteId: string,
      settings: {
        group_name?: string;
        sort_order?: number | null;
      },
    ) => {
      if (!userId) return false;

      const payload = {
        user_id: userId,
        note_id: noteId,
        group_name:
          settings.group_name ??
          noteUserSettings[noteId]?.group_name ??
          "Generale",
        sort_order:
          settings.sort_order ?? noteUserSettings[noteId]?.sort_order ?? null,
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from("editor_note_user_settings")
        .upsert(payload, {
          onConflict: "user_id,note_id",
        });

      if (error) {
        console.error("Errore salvataggio posizione nota:", error);
        return false;
      }

      setNoteUserSettings((prev) => ({
        ...prev,
        [noteId]: {
          group_name: payload.group_name,
          sort_order: payload.sort_order,
        },
      }));

      return true;
    },
    [userId, noteUserSettings],
  );
  const toggleShareNote = useCallback(
    async (note: EditorNote) => {
      if (!canManageNote(note)) return;

      try {
        setShareLoadingId(note.id);

        const nextShareMode = getNextShareMode(note.share_mode);

        const payload = {
          share_mode: nextShareMode,
          shared_by_user_id: nextShareMode !== "private" ? userId : null,
          shared_at:
            nextShareMode !== "private" ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        };

        const { error } = await supabase
          .from("editor_notes")
          .update(payload)
          .eq("id", note.id)
          .eq("user_id", userId);

        if (error) {
          console.error("Errore toggle share note:", error);
          return;
        }

        setNotes((prev) =>
          prev.map((n) =>
            n.id === note.id
              ? {
                  ...n,
                  ...payload,
                }
              : n,
          ),
        );
      } catch (err) {
        console.error("Errore toggleShareNote:", err);
      } finally {
        setShareLoadingId(null);
      }
    },
    [canManageNote, userId],
  );

  const togglePinNote = useCallback(
    async (note: EditorNote) => {
      if (!userId) return;

      const alreadyPinned = pinnedNoteIds.includes(note.id);

      try {
        if (alreadyPinned) {
          const { error } = await supabase
            .from("editor_note_pins")
            .delete()
            .eq("user_id", userId)
            .eq("note_id", note.id);

          if (error) {
            console.error("Errore rimozione pin:", error);
            return;
          }

          setPinnedNoteIds((prev) => prev.filter((id) => id !== note.id));
        } else {
          const { error } = await supabase.from("editor_note_pins").insert({
            user_id: userId,
            note_id: note.id,
          });

          if (error) {
            console.error("Errore aggiunta pin:", error);
            return;
          }

          setPinnedNoteIds((prev) => [...prev, note.id]);
        }
      } catch (err) {
        console.error("Errore togglePinNote:", err);
      }
    },
    [userId, pinnedNoteIds],
  );

  const deleteNote = useCallback(
    async (noteId: string) => {
      try {
        setSaveStatus("saving");

        const { error } = await supabase
          .from("editor_notes")
          .delete()
          .eq("id", noteId)
          .eq("user_id", userId);

        if (error) {
          console.error("Errore delete note:", error);
          setSaveStatus("error");
          return;
        }

        setPinnedNoteIds((prev) => prev.filter((id) => id !== noteId));

        const remaining = notes.filter((n) => n.id !== noteId);

        if (remaining.length === 0) {
          const created = await createNote(
            userId,
            "untitled",
            "text",
            "Generale",
          );
          if (created) {
            setNotes([created]);
            setActiveNoteId(created.id);
          } else {
            setNotes([]);
            setActiveNoteId("");
          }
        } else {
          setNotes(remaining);
          if (activeNoteId === noteId) {
            setActiveNoteId(remaining[0].id);
          }
        }

        setSaveStatus("saved");
      } catch (err) {
        console.error("Errore delete:", err);
        setSaveStatus("error");
      }
    },
    [activeNoteId, createNote, notes, userId],
  );

  const handleCreateGroup = useCallback(async () => {
    const finalName = newGroupName.trim();
    if (!finalName || !userId) return;

    const alreadyExists = noteGroups.some(
      (group) => group.name.trim().toLowerCase() === finalName.toLowerCase(),
    );

    if (alreadyExists) {
      toast("Esiste già una cartella con questo nome.", "error");
      return;
    }

    try {
      const newGroupPayload = {
        user_id: userId,
        name: finalName,
        sort_order: noteGroups.length,
        color: DEFAULT_GROUP_COLOR,
      };

      const { data, error } = await supabase
        .from("editor_note_groups")
        .insert(newGroupPayload)
        .select("id, name, sort_order, color")
        .single();

      if (error) {
        console.error("Errore creazione gruppo:", error);
        return;
      }

      const createdGroup: NoteGroup = {
        id: data.id,
        name: String(data.name || "").trim(),
        sort_order:
          typeof data.sort_order === "number"
            ? data.sort_order
            : noteGroups.length,
        color: data.color || DEFAULT_GROUP_COLOR,
      };

      setNoteGroups((prev) =>
        [...prev, createdGroup].sort((a, b) => a.sort_order - b.sort_order),
      );
      setCollapsedGroups((prev) => ({
        ...prev,
        [createdGroup.name]: true,
      }));
      setNewGroupName("");
      setShowNewGroup(false);
      toast(`Cartella "${createdGroup.name}" creata.`);
    } catch (err) {
      console.error("Errore handleCreateGroup:", err);
    }
  }, [newGroupName, userId, noteGroups]);

  const toggleGroupCollapse = useCallback((groupName: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupName]: !prev[groupName],
    }));
  }, []);
  const handleCleanSharedTabs = useCallback(async () => {
    if (!userId) return;

    const sharedGroupName = "TAB CONDIVISE";

    try {
      let targetGroup = noteGroups.find(
        (group) => group.name.trim().toUpperCase() === sharedGroupName,
      );

      if (!targetGroup) {
        const { data, error } = await supabase
          .from("editor_note_groups")
          .insert({
            user_id: userId,
            name: sharedGroupName,
            sort_order: noteGroups.length,
            color: DEFAULT_GROUP_COLOR,
          })
          .select("id, name, sort_order, color")
          .single();

        if (error) {
          console.error("Errore creazione gruppo TAB CONDIVISE:", error);
          return;
        }

        targetGroup = {
          id: data.id,
          name: data.name,
          sort_order: data.sort_order ?? noteGroups.length,
          color: data.color || DEFAULT_GROUP_COLOR,
        };

        setNoteGroups((prev) =>
          [...prev, targetGroup!].sort((a, b) => a.sort_order - b.sort_order),
        );
      }

      const sharedNotes = notesWithUserPins.filter(
        (note) =>
          note.user_id !== userId &&
          (note.group_name || "Generale").trim().toLowerCase() === "generale" &&
          (note.share_mode === "shared_view" ||
            note.share_mode === "shared_edit"),
      );

      if (sharedNotes.length === 0) return;

      for (const note of sharedNotes) {
        await persistNoteUserSettings(note.id, {
          group_name: sharedGroupName,
          sort_order: note.sort_order ?? null,
        });
      }

      setCollapsedGroups((prev) => ({
        ...prev,
        [sharedGroupName]: true,
      }));
    } catch (err) {
      console.error("Errore handleCleanSharedTabs:", err);
    }
  }, [userId, noteGroups, notesWithUserPins, persistNoteUserSettings]);

  const openGroupEditor = useCallback((group: NoteGroup) => {
    setEditingGroup(group);
    setEditingGroupName(group.name);
    setEditingGroupColor(group.color || DEFAULT_GROUP_COLOR);
    setGroupEditError(null);
  }, []);

  const closeGroupEditor = useCallback(() => {
    setEditingGroup(null);
    setEditingGroupName("");
    setEditingGroupColor(DEFAULT_GROUP_COLOR);
    setGroupEditError(null);
  }, []);

  const saveGroupEditor = useCallback(async () => {
    if (!editingGroup || !userId) return;

    const oldName = editingGroup.name.trim();
    const nextName = editingGroupName.trim();
    const nextColor = editingGroupColor || DEFAULT_GROUP_COLOR;

    if (!nextName) {
      setGroupEditError("Inserisci un nome valido.");
      return;
    }

    const duplicate = noteGroups.some(
      (group) =>
        group.id !== editingGroup.id &&
        group.name.trim().toLowerCase() === nextName.toLowerCase(),
    );

    if (duplicate) {
      setGroupEditError("Esiste già una cartella con questo nome.");
      return;
    }

    const previousGroups = noteGroups;
    const previousSettings = noteUserSettings;
    const previousCollapsed = collapsedGroups;

    setNoteGroups((prev) =>
      prev.map((group) =>
        group.id === editingGroup.id
          ? { ...group, name: nextName, color: nextColor }
          : group,
      ),
    );

    setNoteUserSettings((prev) => {
      const next = { ...prev };
      Object.entries(next).forEach(([noteId, settings]) => {
        if ((settings.group_name || "Generale").trim() === oldName) {
          next[noteId] = { ...settings, group_name: nextName };
        }
      });
      return next;
    });

    setCollapsedGroups((prev) => {
      const next = { ...prev };
      const oldCollapsedValue = next[oldName];
      delete next[oldName];
      next[nextName] = oldCollapsedValue ?? true;
      return next;
    });

    const { error: groupError } = await supabase
      .from("editor_note_groups")
      .update({ name: nextName, color: nextColor })
      .eq("id", editingGroup.id)
      .eq("user_id", userId);

    if (groupError) {
      console.error("Errore aggiornamento gruppo:", groupError);
      setNoteGroups(previousGroups);
      setNoteUserSettings(previousSettings);
      setCollapsedGroups(previousCollapsed);
      setGroupEditError("Errore durante il salvataggio della cartella.");
      return;
    }

    if (oldName !== nextName) {
      const { error: settingsError } = await supabase
        .from("editor_note_user_settings")
        .update({ group_name: nextName, updated_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("group_name", oldName);

      if (settingsError) {
        console.error("Errore aggiornamento note del gruppo:", settingsError);
      }
    }

    closeGroupEditor();
  }, [
    editingGroup,
    userId,
    editingGroupName,
    editingGroupColor,
    noteGroups,
    noteUserSettings,
    collapsedGroups,
    closeGroupEditor,
  ]);

  const saveGroupsOrder = useCallback(
    async (orderedGroups: NoteGroup[]) => {
      if (!userId) return;

      for (const group of orderedGroups) {
        const { error } = await supabase
          .from("editor_note_groups")
          .update({ sort_order: group.sort_order })
          .eq("id", group.id)
          .eq("user_id", userId);

        if (error) {
          console.error("Errore salvataggio ordine gruppo:", error);
        }
      }
    },
    [userId],
  );

  const handleCreateTicketFromMatch = useCallback(
    (match: TaskManagerMatch) => {
      if (!activeNote || !isOwnerOfActiveNote) return;
      if (match.matchedTicket) return;

      const params = new URLSearchParams();

      if (match.clientName?.trim())
        params.set("cliente", match.clientName.trim());
      if (match.title?.trim()) params.set("titolo", match.title.trim());
      if (match.tag?.trim()) params.set("n_tag", match.tag.trim());
      if (match.stato?.trim()) {
        params.set("stato", match.stato.trim());
        params.set("in_lavorazione_ora", match.inLavorazioneOggi ? "1" : "0");
      }
      if (
        match.percentuale_avanzamento !== undefined &&
        match.percentuale_avanzamento !== null
      ) {
        params.set(
          "percentuale_avanzamento",
          String(match.percentuale_avanzamento),
        );
      }
      if (match.rilascio_in_collaudo) {
        params.set("rilascio_in_collaudo", match.rilascio_in_collaudo);
      }
      if (match.rilascio_in_produzione) {
        params.set("rilascio_in_produzione", match.rilascio_in_produzione);
      }
      if (match.note?.trim()) params.set("note", match.note.trim());
      if (userId) params.set("assignee", userId);

      window.open(
        `/new_ticket?${params.toString()}`,
        "_blank",
        "noopener,noreferrer",
      );
    },
    [activeNote, isOwnerOfActiveNote, userId],
  );

  const handleDragEnd = useCallback(
  async (event: any) => {
    const { active, over } = event;
    setDraggedNoteId(null);

    if (!over || active.id === over.id) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    // Riordino cartelle
    if (
      activeId.startsWith("group-sort:") &&
      overId.startsWith("group-sort:")
    ) {
      const activeGroupId = activeId.replace("group-sort:", "");
      const overGroupId = overId.replace("group-sort:", "");

      const oldGroupIndex = noteGroups.findIndex((g) => g.id === activeGroupId);
      const newGroupIndex = noteGroups.findIndex((g) => g.id === overGroupId);

      if (oldGroupIndex === -1 || newGroupIndex === -1) return;

      const reorderedGroups = arrayMove(
        noteGroups,
        oldGroupIndex,
        newGroupIndex,
      ).map((group, index) => ({
        ...group,
        sort_order: index,
      }));

      setNoteGroups(reorderedGroups);
      await saveGroupsOrder(reorderedGroups);
      return;
    }

    // Da qui gestiamo solo TAB / NOTE
    if (activeId.startsWith("group-sort:")) return;

    const activeDraggedNote = notesWithUserPins.find((n) => n.id === activeId);
    if (!activeDraggedNote) return;

    const activeGroup = (activeDraggedNote.group_name || "Generale").trim();

    let targetGroup = activeGroup;
    let targetOverNoteId: string | null = null;

    // Drop diretto sulla cartella (droppable "group:<nome>")
    if (overId.startsWith("group:")) {
      targetGroup = overId.replace("group:", "").trim();
    } else if (overId.startsWith("group-sort:")) {
      // Il drop può risolversi sull'id sortable della cartella:
      // lo mappo al nome della cartella corrispondente
      const overGroupId = overId.replace("group-sort:", "");
      const overGroup = noteGroups.find((g) => g.id === overGroupId);
      if (!overGroup) return;

      targetGroup = overGroup.name.trim();
    } else {
      // Drop sopra una tab: prendo la cartella della tab target
      const overNote = notesWithUserPins.find((n) => n.id === overId);
      if (!overNote) return;

      targetGroup = (overNote.group_name || "Generale").trim();
      targetOverNoteId = overNote.id;
    }

    if (!targetGroup) return;

    const targetGroupNotes = sortTabs(
      notesWithUserPins.filter(
        (note) =>
          note.id !== activeId &&
          (note.group_name || "Generale").trim() === targetGroup,
      ),
    );

    let insertIndex = targetGroupNotes.length;

    if (targetOverNoteId) {
      const overIndex = targetGroupNotes.findIndex(
        (note) => note.id === targetOverNoteId,
      );

      if (overIndex !== -1) {
        insertIndex = overIndex;
      }
    }

    const reorderedTargetGroup = [
      ...targetGroupNotes.slice(0, insertIndex),
      {
        ...activeDraggedNote,
        group_name: targetGroup,
      },
      ...targetGroupNotes.slice(insertIndex),
    ].map((note, index) => ({
      ...note,
      sort_order: index,
    }));

    // Aggiornamento ottimistico locale
    setNoteUserSettings((prev) => {
      const next = { ...prev };

      reorderedTargetGroup.forEach((note) => {
        next[note.id] = {
          group_name: targetGroup,
          sort_order: note.sort_order ?? null,
        };
      });

      return next;
    });

    // Espandi la cartella di destinazione per mostrare la nota spostata
    setCollapsedGroups((prev) => ({ ...prev, [targetGroup]: false }));

    // Salvataggio su Supabase
    for (const note of reorderedTargetGroup) {
      await persistNoteUserSettings(note.id, {
        group_name: targetGroup,
        sort_order: note.sort_order ?? null,
      });
    }
  },
  [notesWithUserPins, noteGroups, saveGroupsOrder, persistNoteUserSettings],
);

  const syncTicketData = useCallback(
    async (allLines: string[], startIndex: number) => {
      const firstLine = allLines[startIndex];
      if (!isTicketStartLine(firstLine)) return;

      const riga = parseRigaTask(firstLine);
      const { clientName, tag, title } = riga;

      if (!clientName) return;
      if (!tag && !title) return;

      const finalNote = notaDelBlocco(allLines, startIndex, riga.testoPrimaRiga);
      const updates: any = aggiornamentiDaRiga(riga, finalNote);

      try {
        let matchedTicket: TicketRecord | null = null;

        if (tag) {
          matchedTicket =
            allTickets.find(
              (t) =>
                normalizeString(t.cliente) === normalizeString(clientName) &&
                normalizeString(t.n_tag) === normalizeString(tag),
            ) || null;
        }

        if (!matchedTicket && !tag && title) {
          matchedTicket =
            allTickets.find(
              (t) =>
                normalizeString(t.cliente) === normalizeString(clientName) &&
                normalizeString(t.titolo) === normalizeString(title),
            ) || null;
        }

        if (!matchedTicket) return;

        const { error } = await supabase
          .from("ticket")
          .update(updates)
          .eq("id", matchedTicket.id);

        if (error) {
          console.error("Errore sync ticket:", error);
          return;
        }

        setAllTickets((prev) =>
          prev.map((t) =>
            t.id === matchedTicket!.id ? { ...t, ...updates } : t,
          ),
        );
      } catch (err) {
        console.error("Errore sync ticket:", err);
      }
    },
    [allTickets],
  );

  const syncAllTextTickets = useCallback(
    async (content: string) => {
      const lines = content.split("\n");

      for (let i = 0; i < lines.length; i++) {
        if (isTicketStartLine(lines[i])) {
          await syncTicketData(lines, i);
        }
      }
    },
    [syncTicketData],
  );

  const updateCursorPosition = useCallback(() => {
    const textarea = editorRef.current;
    if (!textarea) return;

    const pos = textarea.selectionStart;
    const before = textarea.value.slice(0, pos);
    const lines = before.split("\n");
    const line = lines.length;
    const col = lines[lines.length - 1].length + 1;

    setCursorInfo({ line, col });
  }, []);

  // Utenti registrati al gestionale, per le menzioni @ (nome e cognome)
  useEffect(() => {
    if (!authReady) return;

    (async () => {
      const { data, error } = await supabase
        .from("profili")
        .select("id, nome, nome_completo");

      if (error) {
        console.error("Errore caricamento profili per menzioni:", error.message);
        return;
      }

      setProfiliUtenti(
        (data || []).map((p: any) => ({
          id: p.id,
          nome: p.nome_completo || p.nome || "Sconosciuto",
        }))
      );
    })();
  }, [authReady]);

  // Apertura diretta di una nota (click sul popup giallo di ping):
  // gestisce sia il query param ?note= sia l'evento custom quando la
  // pagina è già montata
  useEffect(() => {
    const openNote = (noteId: string | null) => {
      if (noteId && notes.some((n) => n.id === noteId)) {
        setActiveNoteId(noteId);
      }
    };

    const params = new URLSearchParams(window.location.search);
    const noteParam = params.get("note");

    if (noteParam && notes.some((n) => n.id === noteParam)) {
      openNote(noteParam);
      window.history.replaceState({}, "", "/note_board");
    }

    const onOpenNote = (e: Event) => {
      openNote((e as CustomEvent).detail?.noteId ?? null);
    };

    window.addEventListener("myhrm:open-note", onOpenNote);
    return () => window.removeEventListener("myhrm:open-note", onOpenNote);
  }, [notes]);

  const mentionCandidates = useMemo(() => {
    if (!mentionState) return [];
    const q = mentionState.query.toLowerCase().trim();
    return profiliUtenti
      .filter((p) => !q || p.nome.toLowerCase().includes(q))
      .slice(0, 8);
  }, [mentionState, profiliUtenti]);

  const insertMention = useCallback(
    (utente: { id: string; nome: string }) => {
      const textarea = editorRef.current;
      if (!textarea || !mentionState || !activeNote) return;

      const caret = textarea.selectionStart;
      const value = textarea.value;
      const start = mentionState.anchor; // posizione della @
      const inserted = `@${utente.nome} `;

      const nextValue = value.slice(0, start) + inserted + value.slice(caret);

      setEditorValue(nextValue);
      setHasUnsavedChanges(true);
      setSaveStatus("idle");
      setMentionState(null);

      requestAnimationFrame(() => {
        if (!editorRef.current) return;
        const pos = start + inserted.length;
        editorRef.current.focus();
        editorRef.current.selectionStart = pos;
        editorRef.current.selectionEnd = pos;
        updateCursorPosition();
      });

      // Ping realtime all'utente menzionato (popup giallo)
      if (utente.id !== userId) {
        void sendNotePingNotification(supabase, {
          noteId: activeNote.id,
          noteTitle: activeNote.file_name,
          targetUserId: utente.id,
        });
      }
    },
    [mentionState, activeNote, userId, updateCursorPosition]
  );

  const extractTaskManagerEntries = useCallback(
    (content: string): TaskManagerMatch[] => {
      const lines = content.split("\n");
      const results: TaskManagerMatch[] = [];

      for (let startIndex = 0; startIndex < lines.length; startIndex++) {
        const firstLine = lines[startIndex];

        if (!isTicketStartLine(firstLine)) continue;

        const riga = parseRigaTask(firstLine);
        const { clientName, tag, title, stato } = riga;
        const note = notaDelBlocco(lines, startIndex, riga.testoPrimaRiga);
        const percentuale_avanzamento = riga.percentuale_avanzamento;
        const rilascio_in_collaudo = riga.rilascio_in_collaudo;
        const rilascio_in_produzione = riga.rilascio_in_produzione;

        let queryField: "n_tag" | "title" | null = null;
        let queryValue: string | null = null;
        let matchedTicket: TicketRecord | null = null;
        let tagOnlyTicket: TicketRecord | null = null;
        let clienteMismatch = false;
        let valid = true;
        let reason = "";

        if (!clientName) {
          valid = false;
          reason = "Cliente mancante";
        } else if (tag) {
          queryField = "n_tag";
          queryValue = tag;

          matchedTicket =
            allTickets.find(
              (t) =>
                normalizeString(t.cliente) === normalizeString(clientName) &&
                normalizeString(t.n_tag) === normalizeString(tag),
            ) || null;

          if (!matchedTicket) {
            tagOnlyTicket =
              allTickets.find(
                (t) => normalizeString(t.n_tag) === normalizeString(tag),
              ) || null;

            if (tagOnlyTicket) {
              matchedTicket = tagOnlyTicket;
              clienteMismatch = true;
              valid = false;
              reason = "Cliente diverso rispetto al ticket con questo TAG";
            } else {
              valid = false;
              reason = "Nessun ticket trovato per cliente + TAG";
            }
          }
        } else if (title) {
          queryField = "title";
          queryValue = title;

          matchedTicket =
            allTickets.find(
              (t) =>
                normalizeString(t.cliente) === normalizeString(clientName) &&
                normalizeString(t.titolo) === normalizeString(title),
            ) || null;

          if (!matchedTicket) {
            valid = false;
            reason = "Nessun ticket trovato per cliente + titolo";
          }
        } else {
          valid = false;
          reason = "TAG e titolo mancanti";
        }

        results.push({
          lineIndex: startIndex,
          rawLine: firstLine,
          clientName,
          tag,
          title,
          note,
          stato,
          percentuale_avanzamento,
          rilascio_in_collaudo,
          rilascio_in_produzione,
          matchedTicket,
          queryField,
          queryValue,
          valid,
          reason: valid ? undefined : reason,
          tagOnlyTicket,
          clienteMismatch,
          inLavorazioneOggi: riga.inLavorazioneOggi,
          avvisi: riga.avvisi,
        });
      }

      return results;
    },
    [allTickets],
  );

  const handleScanTaskManager = useCallback(() => {
    if (!activeNote || activeNote.note_type !== "taskmanager") return;

    try {
      setScanStatus("scanning");
      const matches = extractTaskManagerEntries(editorValue || "");
      setTaskMatches(matches);
      setShowScanPanel(true);
      setScanStatus("done");
    } catch (err) {
      console.error("Errore scansione taskmanager:", err);
      setScanStatus("error");
    }
  }, [activeNote, extractTaskManagerEntries, editorValue]);

  /**
   * Scansiona il testo e aggiorna i ticket trovati.
   * Si usa dopo il salvataggio della nota (Salva modifiche) e dal
   * pulsante "Aggiorna ticket". Lavora sempre sul testo passato, così
   * non scrive nei ticket dati di una scansione precedente.
   */
  const handleUpdateMatchedTickets = useCallback(async (
    testo?: string,
    opzioni: { dopoSalvataggio?: boolean } = {},
  ) => {
    if (!activeNote || activeNote.note_type !== "taskmanager") return;
    if (!isOwnerOfActiveNote) return;

    // 1. Scansione
    setScanStatus("scanning");
    const content = (typeof testo === "string" ? testo : editorValue) || "";
    const freshMatches = extractTaskManagerEntries(content);
    setTaskMatches(freshMatches);
    setShowScanPanel(true);
    setScanStatus("done");

    const daAggiornare = freshMatches.filter(
      (m) => m.valid && m.matchedTicket?.id,
    );

    if (!daAggiornare.length) {
      toast(
        opzioni.dopoSalvataggio
          ? freshMatches.length
            ? "Nota salvata. Nessun ticket valido da aggiornare: controlla il risultato della scansione."
            : "Nota salvata."
          : "Nessun ticket valido da aggiornare.",
        opzioni.dopoSalvataggio && !freshMatches.length ? "info" : "error",
      );
      return;
    }

    // 2. Aggiornamento dei ticket trovati

    const lines = content.split("\n");
    let aggiornati = 0;
    const falliti: string[] = [];

    try {
      setUpdateStatus("updating");

      for (const match of daAggiornare) {
        const ticketId = match.matchedTicket!.id;
        const riga = parseRigaTask(lines[match.lineIndex] ?? match.rawLine);
        const updates: any = aggiornamentiDaRiga(riga, match.note);

        const { data, error } = await supabase
          .from("ticket")
          .update(updates)
          .eq("id", ticketId)
          .select("id");

        if (error || !data || data.length === 0) {
          console.error(
            "Errore aggiornamento ticket:",
            error?.message ?? "nessuna riga aggiornata",
            match,
          );
          falliti.push(match.tag || match.title || `riga ${match.lineIndex + 1}`);
          continue;
        }

        aggiornati += 1;
        setAllTickets((prev) =>
          prev.map((t) => (t.id === ticketId ? { ...t, ...updates } : t)),
        );
      }

      if (falliti.length) {
        setUpdateStatus("error");
        toast(
          `Aggiornati ${aggiornati} ticket su ${daAggiornare.length}. Non aggiornati: ${falliti.join(", ")}.`,
          "error",
        );
      } else {
        setUpdateStatus("done");
        toast(
          aggiornati === 1 ? "1 ticket aggiornato." : `${aggiornati} ticket aggiornati.`,
        );
      }
    } catch (err) {
      console.error("Errore update matched tickets:", err);
      setUpdateStatus("error");
      toast("Aggiornamento dei ticket non riuscito.", "error");
    } finally {
      setTimeout(() => {
        setUpdateStatus("idle");
      }, 3000);
    }
  }, [activeNote, isOwnerOfActiveNote, editorValue, extractTaskManagerEntries]);

  const handleEditorChange = useCallback(
    (value: string) => {
      if (
        !activeNote ||
        (activeNote.note_type !== "text" &&
          activeNote.note_type !== "taskmanager") ||
        !canEditActiveNote
      ) {
        return;
      }

      setEditorValue(value);
      setHasUnsavedChanges(true);
      setSaveStatus("idle");

      // Rileva la menzione @ in corso (solo note testuali)
      if (activeNote.note_type === "text") {
        requestAnimationFrame(() => {
          const textarea = editorRef.current;
          if (!textarea) return;

          const caret = textarea.selectionStart;
          const before = value.slice(0, caret);
          const match = before.match(
            /(^|[\s(,;])@([A-Za-zÀ-ÿ'’.]*(?:\s[A-Za-zÀ-ÿ'’.]*)?)$/
          );

          if (match) {
            setMentionState({
              query: match[2],
              anchor: caret - match[2].length - 1,
            });
            setMentionIndex(0);
          } else {
            setMentionState(null);
          }
        });
      } else {
        setMentionState(null);
      }
    },
    [activeNote, canEditActiveNote],
  );

  const handleEditorBlur = useCallback(async () => {
    return;
  }, []);

  const handleEditorKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      // Navigazione del dropdown menzioni
      if (mentionState && mentionCandidates.length > 0) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setMentionIndex((i) => (i + 1) % mentionCandidates.length);
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          setMentionIndex(
            (i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length
          );
          return;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          e.preventDefault();
          insertMention(mentionCandidates[mentionIndex]);
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          setMentionState(null);
          return;
        }
      }

      if (e.key !== "Tab") return;

      e.preventDefault();

      const textarea = e.currentTarget;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const value = textarea.value;
      const tab = "\t";

      const nextValue = value.slice(0, start) + tab + value.slice(end);

      setEditorValue(nextValue);
      setHasUnsavedChanges(true);
      setSaveStatus("idle");

      requestAnimationFrame(() => {
        if (!editorRef.current) return;
        editorRef.current.selectionStart = start + tab.length;
        editorRef.current.selectionEnd = start + tab.length;
        updateCursorPosition();
      });
    },
    [
      activeNote,
      canEditActiveNote,
      persistNote,
      updateCursorPosition,
      mentionState,
      mentionCandidates,
      mentionIndex,
      insertMention,
    ],
  );

  const handleCreateNote = useCallback(
    async (type: NoteType) => {
      if (!userId) return;

      const targetGroup =
        newGroupName.trim() &&
        noteGroups.some((g) => g.name === newGroupName.trim())
          ? newGroupName.trim()
          : "Generale";

      const created = await createNote(
        userId,
        `${type === "todo" ? "todo" : type === "taskmanager" ? "taskmanager" : "note"}-${Date.now()}`,
        type,
        targetGroup,
      );

      if (!created) return;

      setNotes((prev) => sortTabs([created, ...prev]));
      setActiveNoteId(created.id);
      setTaskMatches([]);
      setShowPreview(false);
      setEditorValue("");
    },
    [createNote, notes.length, userId, newGroupName, noteGroups],
  );

  /** Elimina una singola nota/task (solo il proprietario), dopo conferma. */
  const handleDeleteSingleNote = useCallback(
    async (note: EditorNote) => {
      if (!userId || note.user_id !== userId) return;

      const condivisa =
        note.share_mode === "shared_view" || note.share_mode === "shared_edit";
      const tipo =
        note.note_type === "todo"
          ? "la lista to do"
          : note.note_type === "taskmanager"
            ? "il task"
            : "la nota";

      const ok = await confirmDialog({
        title: `Eliminare "${note.file_name}"?`,
        message: condivisa
          ? `Elimini ${tipo} anche per le persone con cui è condivisa. L'operazione non si può annullare.`
          : `Elimini ${tipo} definitivamente. L'operazione non si può annullare.`,
        confirmLabel: "Elimina",
        tone: "danger",
      });
      if (!ok) return;

      await deleteNote(note.id);
    },
    [userId, deleteNote],
  );

  /**
   * Elimina una cartella: le note che contiene non vengono eliminate,
   * passano nella cartella Generale. La cartella Generale non si elimina.
   */
  const handleDeleteGroup = useCallback(
    async (group: NoteGroup) => {
      if (!userId) return;

      const nome = group.name.trim();
      if (nome.toLowerCase() === "generale") return;

      const contenute = notesWithUserPins.filter(
        (note) => (note.group_name || "Generale").trim() === nome,
      );

      const ok = await confirmDialog({
        title: `Eliminare la cartella "${nome}"?`,
        message:
          contenute.length === 0
            ? "La cartella è vuota."
            : contenute.length === 1
              ? "La nota che contiene non viene eliminata: passa nella cartella Generale."
              : `Le ${contenute.length} note che contiene non vengono eliminate: passano nella cartella Generale.`,
        confirmLabel: "Elimina cartella",
        tone: "danger",
      });
      if (!ok) return;

      for (const note of contenute) {
        const spostata = await persistNoteUserSettings(note.id, {
          group_name: "Generale",
          sort_order: note.sort_order ?? null,
        });

        if (!spostata) {
          toast(
            "Non è stato possibile spostare tutte le note in Generale: la cartella non è stata eliminata.",
            "error",
          );
          return;
        }
      }

      const { error } = await supabase
        .from("editor_note_groups")
        .delete()
        .eq("id", group.id)
        .eq("user_id", userId);

      if (error) {
        console.error("Errore eliminazione cartella:", error.message, error);
        toast("Eliminazione della cartella non riuscita.", "error");
        return;
      }

      setNoteGroups((prev) => prev.filter((g) => g.id !== group.id));
      setCollapsedGroups((prev) => {
        const next = { ...prev };
        delete next[nome];
        if (contenute.length > 0) next["Generale"] = false;
        return next;
      });
      toast(`Cartella "${nome}" eliminata.`);
    },
    [userId, notesWithUserPins, persistNoteUserSettings],
  );

  const handleManualSave = useCallback(async () => {
    if (!activeNote || !canEditActiveNote) return;

    if (
      activeNote.note_type === "text" ||
      activeNote.note_type === "taskmanager"
    ) {
      const patch: Partial<EditorNote> = {
        content: editorValue,
      };

      if (isOwnerOfActiveNote) {
        patch.note_type = activeNote.note_type;
        patch.file_name = activeNote.file_name;
        patch.group_name = activeNote.group_name;
      }

      const saved = await persistNote(activeNote.id, patch);

      if (saved) {
        setHasUnsavedChanges(false);

        if (activeNote.note_type === "text") {
          await syncAllTextTickets(editorValue);
        }

        // Task Manager: prima il salvataggio della nota, poi la scansione,
        // poi l'aggiornamento dei ticket (solo per il proprietario).
        if (activeNote.note_type === "taskmanager" && isOwnerOfActiveNote) {
          await handleUpdateMatchedTickets(editorValue, {
            dopoSalvataggio: true,
          });
        }
      }

      return;
    }

    const patch: Partial<EditorNote> = {
      todo_items: activeNote.todo_items,
    };

    if (isOwnerOfActiveNote) {
      patch.content = activeNote.content;
      patch.note_type = activeNote.note_type;
      patch.file_name = activeNote.file_name;
      patch.group_name = activeNote.group_name;
    }

    const saved = await persistNote(activeNote.id, patch);

    if (saved) {
      setHasUnsavedChanges(false);
    }
  }, [
    activeNote,
    persistNote,
    canEditActiveNote,
    isOwnerOfActiveNote,
    editorValue,
    syncAllTextTickets,
    handleUpdateMatchedTickets,
  ]);

  const updateActiveTodoItems = useCallback(
    async (updater: (items: TodoItem[]) => TodoItem[]) => {
      if (!activeNote || activeNote.note_type !== "todo" || !canEditActiveNote)
        return;

      const nextItems = updater(activeNote.todo_items || []);

      setNotes((prev) =>
        prev.map((note) =>
          note.id === activeNote.id
            ? {
                ...note,
                todo_items: nextItems,
                updated_at: new Date().toISOString(),
              }
            : note,
        ),
      );

      if (autosaveTimeoutRef.current) {
        clearTimeout(autosaveTimeoutRef.current);
      }

      autosaveTimeoutRef.current = setTimeout(() => {
        persistNote(activeNote.id, { todo_items: nextItems });
      }, 500);
    },
    [activeNote, persistNote, canEditActiveNote],
  );

  const addTodoItem = useCallback(() => {
    updateActiveTodoItems((items) => [
      ...items,
      {
        id: crypto.randomUUID(),
        text: "",
        done: false,
      },
    ]);
  }, [updateActiveTodoItems]);

  const toggleTodoItem = useCallback(
    (itemId: string) => {
      updateActiveTodoItems((items) =>
        items.map((item) =>
          item.id === itemId ? { ...item, done: !item.done } : item,
        ),
      );
    },
    [updateActiveTodoItems],
  );

  const changeTodoItemText = useCallback(
    (itemId: string, text: string) => {
      updateActiveTodoItems((items) =>
        items.map((item) => (item.id === itemId ? { ...item, text } : item)),
      );
    },
    [updateActiveTodoItems],
  );

  const deleteTodoItem = useCallback(
    (itemId: string) => {
      updateActiveTodoItems((items) =>
        items.filter((item) => item.id !== itemId),
      );
    },
    [updateActiveTodoItems],
  );

  const changeNoteType = useCallback(
    async (nextType: NoteType) => {
      if (
        !activeNote ||
        activeNote.note_type === nextType ||
        !isOwnerOfActiveNote
      )
        return;

      const patch: Partial<EditorNote> =
        nextType === "text"
          ? { note_type: "text", todo_items: [] }
          : nextType === "todo"
            ? { note_type: "todo", content: "" }
            : { note_type: "taskmanager", todo_items: [] };

      setNotes((prev) =>
        prev.map((note) =>
          note.id === activeNote.id
            ? {
                ...note,
                ...patch,
                updated_at: new Date().toISOString(),
              }
            : note,
        ),
      );

      setTaskMatches([]);
      setShowPreview(false);
      await persistNote(activeNote.id, patch);
    },
    [activeNote, persistNote, isOwnerOfActiveNote],
  );

  const isClienteMismatch = useCallback((match: TaskManagerMatch) => {
    return Boolean(match.clienteMismatch && match.matchedTicket);
  }, []);

  const handleFixCliente = useCallback(
    async (match: TaskManagerMatch) => {
      if (!activeNote || activeNote.note_type !== "taskmanager") return;
      if (!isOwnerOfActiveNote) return;
      if (!match.matchedTicket?.cliente) return;

      const key = `${match.lineIndex}-${match.queryValue || match.matchedTicket?.id}`;

      try {
        setFixingClienteKey(key);

        const correctClient = match.matchedTicket.cliente.trim();
        const lines = (editorValue || "").split("\n");

        if (match.lineIndex < 0 || match.lineIndex >= lines.length) return;

        const originalLine = lines[match.lineIndex];
        const clientToken = correctClient.includes(" ")
          ? `@"${correctClient}"`
          : `@${correctClient}`;
        const updatedLine = originalLine.replace(
          /@"([^"]+)"|@([^\s]+)/,
          clientToken,
        );

        lines[match.lineIndex] = updatedLine;

        const updatedContent = lines.join("\n");

        setEditorValue(updatedContent);
        await persistNote(activeNote.id, { content: updatedContent });

        const rescanned = extractTaskManagerEntries(updatedContent);
        setTaskMatches(rescanned);
      } finally {
        setFixingClienteKey(null);
      }
    },
    [
      activeNote,
      persistNote,
      extractTaskManagerEntries,
      isOwnerOfActiveNote,
      editorValue,
    ],
  );

  useEffect(() => {
    let mounted = true;

    const initAuth = async () => {
      try {
        setLoading(true);
        setAuthError(null);

        const { data, error } = await supabase.auth.getSession();

        if (error) {
          console.error("Errore getSession:", error);
        }

        const session = data.session;

        if (!mounted) return;

        if (session?.user) {
          setUserId(session.user.id);
          setAuthReady(true);
        } else {
          setAuthReady(true);
          setAuthError("Utente non autenticato");
        }
      } catch (err) {
        console.error("Errore init auth:", err);
        if (mounted) {
          setAuthReady(true);
          setAuthError("Errore autenticazione");
        }
      }
    };

    initAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;

      if (session?.user) {
        setUserId(session.user.id);
        setAuthError(null);
        setAuthReady(true);
      } else {
        setUserId("");
        setNotes([]);
        setPinnedNoteIds([]);
        setNoteGroups([]);
        setActiveNoteId("");
        setAuthError("Utente non autenticato");
        setAuthReady(true);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 6,
      },
    }),
  );

  useEffect(() => {
    const initData = async () => {
      if (!authReady) return;

      if (!userId) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);

        await Promise.all([
          fetchTickets(),
          fetchClienti(),
          loadNotes(userId),
          loadGroups(userId),
          loadPinnedNotes(userId),
          loadNoteUserSettings(userId),
        ]);
      } catch (err) {
        console.error("Errore initData:", err);
      } finally {
        setLoading(false);
      }
    };

    initData();
  }, [
    authReady,
    userId,
    fetchTickets,
    fetchClienti,
    loadNotes,
    loadGroups,
    loadPinnedNotes,
    loadNoteUserSettings,
  ]);

  useEffect(() => {
    if (
      activeNote &&
      (activeNote.note_type === "text" ||
        activeNote.note_type === "taskmanager")
    ) {
      setEditorValue(activeNote.content || "");
    } else {
      setEditorValue("");
    }

    setHasUnsavedChanges(false);
    setSaveStatus("saved");
  }, [activeNoteId, activeNote?.content, activeNote?.note_type]);

  // ------------------------------------------------------------------
  // Aggiornamenti in tempo reale (altre persone, altre schede, altri
  // dispositivi). Le tabelle devono essere nella pubblicazione
  // supabase_realtime: vedi supabase/note_realtime.sql.
  // ------------------------------------------------------------------

  const isNotaVisibile = useCallback(
    (row: any) =>
      Boolean(row) &&
      (row.user_id === userId ||
        row.share_mode === "shared_view" ||
        row.share_mode === "shared_edit"),
    [userId],
  );

  useRealtimeTable({
    supabase,
    table: "editor_notes",
    enabled: Boolean(userId),
    onChange: (payload) => {
      if (payload.eventType === "DELETE") {
        const id = (payload.old as any)?.id;
        if (!id || !notes.some((n) => n.id === id)) return;
        const rimaste = notes.filter((n) => n.id !== id);
        setNotes((prev) => prev.filter((n) => n.id !== id));
        if (activeNoteId === id) {
          setActiveNoteId(rimaste[0]?.id ?? "");
          toast("La nota che avevi aperto è stata eliminata.");
        }
        setPinnedNoteIds((prev) => prev.filter((pid) => pid !== id));
        setPendingRemote((prev) => (prev?.noteId === id ? null : prev));
        return;
      }

      const row = payload.new as any;
      if (!row?.id) return;

      // Nota non più visibile (es. condivisione tolta).
      if (!isNotaVisibile(row)) {
        setNotes((prev) => prev.filter((n) => n.id !== row.id));
        if (activeNoteId === row.id) {
          setActiveNoteId(notes.find((n) => n.id !== row.id)?.id ?? "");
        }
        return;
      }

      const arrivata = normalizeNote(row);
      const attuale = notes.find((n) => n.id === row.id);

      if (!attuale) {
        setNotes((prev) =>
          prev.some((n) => n.id === row.id)
            ? prev
            : sortTabs([arrivata, ...prev]),
        );
        return;
      }

      // Eco di un nostro salvataggio: stessa data di modifica, niente da fare.
      // (Non si confrontano le date come "più vecchia/più nuova" perché
      // updated_at arriva dall'orologio di chi salva.)
      if (
        attuale.updated_at &&
        row.updated_at &&
        new Date(row.updated_at).getTime() ===
          new Date(attuale.updated_at).getTime()
      ) {
        return;
      }

      const contenutoCambiato = (arrivata.content || "") !== (attuale.content || "");
      const conflitto =
        row.id === activeNoteId &&
        hasUnsavedChanges &&
        contenutoCambiato &&
        (attuale.note_type === "text" || attuale.note_type === "taskmanager") &&
        arrivata.content !== editorValue;

      setNotes((prev) =>
        prev.map((n) =>
          n.id === row.id
            ? {
                ...n,
                ...arrivata,
                // In conflitto teniamo il testo attuale finché l'utente non sceglie.
                content: conflitto ? n.content : arrivata.content,
              }
            : n,
        ),
      );

      if (conflitto) {
        setPendingRemote({
          noteId: row.id,
          content: arrivata.content || "",
          updatedAt: row.updated_at,
        });
      } else if (pendingRemote?.noteId === row.id) {
        setPendingRemote(null);
      }
    },
  });

  useRealtimeTable({
    supabase,
    table: "editor_note_groups",
    enabled: Boolean(userId),
    onChange: (payload) => {
      if (payload.eventType === "DELETE") {
        const id = (payload.old as any)?.id;
        if (id) setNoteGroups((prev) => prev.filter((g) => g.id !== id));
        return;
      }

      const row = payload.new as any;
      if (!row?.id || row.user_id !== userId) return;

      const gruppo: NoteGroup = {
        id: row.id,
        name: String(row.name || "").trim(),
        sort_order: typeof row.sort_order === "number" ? row.sort_order : 0,
        color:
          typeof row.color === "string" && row.color.trim()
            ? row.color
            : DEFAULT_GROUP_COLOR,
      };

      setNoteGroups((prev) => {
        const esiste = prev.some((g) => g.id === gruppo.id);
        const next = esiste
          ? prev.map((g) => (g.id === gruppo.id ? gruppo : g))
          : [...prev, gruppo];
        return next.slice().sort((a, b) => a.sort_order - b.sort_order);
      });
    },
  });

  useRealtimeTable({
    supabase,
    table: "editor_note_user_settings",
    enabled: Boolean(userId),
    filter: userId ? `user_id=eq.${userId}` : undefined,
    onChange: (payload) => {
      if (payload.eventType === "DELETE") return;
      const row = payload.new as any;
      if (!row?.note_id || row.user_id !== userId) return;
      setNoteUserSettings((prev) => ({
        ...prev,
        [row.note_id]: {
          group_name: row.group_name || "Generale",
          sort_order: row.sort_order ?? null,
        },
      }));
    },
  });

  useRealtimeTable({
    supabase,
    table: "editor_note_pins",
    enabled: Boolean(userId),
    onChange: () => {
      if (userId) void loadPinnedNotes(userId);
    },
  });

  const applicaVersioneRemota = useCallback(() => {
    if (!pendingRemote) return;
    const { noteId, content } = pendingRemote;
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, content } : n)),
    );
    if (noteId === activeNoteId) {
      setEditorValue(content);
      setHasUnsavedChanges(false);
    }
    setPendingRemote(null);
  }, [pendingRemote, activeNoteId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleManualSave();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleManualSave]);

  useEffect(() => {
    setTaskMatches([]);
    setScanStatus("idle");
    setUpdateStatus("idle");
    setShowPreview(false);
    setShowScanPanel(false);
    setPendingRemote(null);
  }, [activeNoteId]);

  if (loading) {
    return (
      <div className="ui-page">
        <PageHeader title="Note" showSearch={false} />
        <p className="ui-meta" role="status">Caricamento delle note…</p>
      </div>
    );
  }

  if (authError && !userId) {
    return (
      <div className="ui-page">
        <PageHeader title="Note" showSearch={false} />
        <p className="ui-error" role="alert">{authError}</p>
      </div>
    );
  }

  return (
    <div className="ui-page is-full !gap-6">
      <PageHeader title="Note" showSearch={false} />
    <div className="flex h-[calc(100dvh-260px)] min-h-[520px] w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--ui-card)] text-[var(--ui-fg)] shadow-[var(--shadow-card)]">
      <aside className="w-[320px] bg-[var(--bg)] border-r border-[var(--ui-divider)] flex flex-col shrink-0">
        <div className="h-12 px-3 border-b border-[var(--ui-divider)] flex items-center justify-between gap-2 text-sm font-bold tracking-wide text-[var(--ui-fg)]">
          <div className="flex items-center gap-2">
            <FileText size={16} />
            Note
          </div>

          <button
            type="button"
            onClick={handleCleanSharedTabs}
            className="h-7 px-2 rounded bg-[var(--ui-sunken)] hover:bg-[color-mix(in_srgb,var(--ui-link)_12%,transparent)] text-[11px] font-bold uppercase tracking-wide text-[var(--ui-fg)]/80"
            title="Sposta tutte le tab condivise nella cartella TAB CONDIVISE"
          >
            Pulisci
          </button>
        </div>

        <div className="p-2 border-b border-[var(--ui-divider)]">
          <div className="flex items-center gap-2 bg-[var(--ui-card)] border border-[var(--ui-divider)] rounded px-2 h-9">
            <Search size={14} className="text-[var(--ui-fg)]/60" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cerca note o gruppi..."
              className="bg-transparent outline-none w-full text-sm text-[var(--ui-fg)] placeholder:text-[var(--ui-fg)]/40"
            />
          </div>
        </div>

        <div className="p-2 flex gap-2 border-b border-[var(--ui-divider)]">
          <button
            type="button"
            onClick={() => handleCreateNote("text")}
            className="flex-1 h-9 rounded bg-[var(--cobalt-500)] hover:bg-[var(--cobalt-400)] text-[var(--paper-100)] text-sm flex items-center justify-center gap-2"
          >
            <Plus size={14} />
            Testo
          </button>

          <button
            type="button"
            onClick={() => handleCreateNote("todo")}
            className="flex-1 h-9 rounded bg-[var(--cobalt-600)] hover:bg-[var(--cobalt-400)] text-[var(--paper-100)] text-sm flex items-center justify-center gap-2"
          >
            <CheckSquare size={14} />
            To do
          </button>

          <button
            type="button"
            onClick={() => handleCreateNote("taskmanager")}
            className="flex-1 h-9 rounded bg-[var(--honey-300)] hover:bg-[var(--honey-400)] text-[var(--cobalt-900)] text-sm flex items-center justify-center gap-2"
          >
            <FileText size={14} />
            Task
          </button>

          <button
            type="button"
            onClick={() => {
              setShowNewGroup((prev) => !prev);
              setNewGroupName("");
            }}
            aria-expanded={showNewGroup}
            aria-controls="nuova-cartella"
            className={`w-10 h-9 rounded flex items-center justify-center transition ${
              showNewGroup
                ? "bg-[var(--ui-ink-bg)] text-[var(--ui-ink-fg)]"
                : "bg-[var(--ui-sunken)] text-[var(--ui-fg)] hover:bg-[color-mix(in_srgb,var(--ui-link)_12%,transparent)]"
            }`}
            title="Nuova cartella"
            aria-label="Nuova cartella"
          >
            <FolderPlus size={15} />
          </button>
        </div>

        {showNewGroup && (
          <form
            id="nuova-cartella"
            className="p-2 border-b border-[var(--ui-divider)] flex flex-col gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              handleCreateGroup();
            }}
          >
            <label
              htmlFor="nuova-cartella-nome"
              className="ui-meta text-[11px] uppercase tracking-wider text-[var(--ui-fg-2)]"
            >
              Nome della nuova cartella
            </label>
            <div className="flex gap-2">
              <input
                id="nuova-cartella-nome"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setShowNewGroup(false);
                    setNewGroupName("");
                  }
                }}
                placeholder="Es. Esselunga"
                autoFocus
                maxLength={80}
                className="min-w-0 flex-1 h-9 rounded bg-[var(--ui-card)] border border-[var(--ui-field-border)] px-2 text-sm text-[var(--ui-fg)] outline-none focus:border-[var(--ui-link)] placeholder:text-[var(--ui-fg-2)] placeholder:opacity-60"
              />
              <button
                type="submit"
                disabled={!newGroupName.trim()}
                className="h-9 px-3 rounded bg-[var(--cobalt-500)] hover:bg-[var(--cobalt-400)] text-[var(--paper-100)] text-sm disabled:opacity-50"
              >
                Crea
              </button>
            </div>
            <p className="m-0 text-[11px] text-[var(--ui-fg-2)]">
              Invio per creare, Esc per annullare.
            </p>
          </form>
        )}


        <div className="flex-1 overflow-y-auto">
          <DndContext
            sensors={sensors}
            collisionDetection={noteBoardCollisionDetection}
            onDragStart={(event) => {
              const id = String(event.active.id);
              setDraggedNoteId(id.startsWith('group-sort:') ? null : id);
            }}
            onDragCancel={() => setDraggedNoteId(null)}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={filteredNotes.map((note) => note.id)}
              strategy={verticalListSortingStrategy}
            >
              <SortableContext
                items={noteGroups.map((group) => `group-sort:${group.id}`)}
                strategy={verticalListSortingStrategy}
              >
                {noteGroups.map((group) => {
                  const groupName = group.name;
                  const groupItems = sortTabs(
                    filteredNotes.filter(
                      (note) =>
                        (note.group_name || "Generale").trim() ===
                        group.name.trim(),
                    ),
                  );
                  const isCollapsed = collapsedGroups[groupName] ?? true;

                  return (
                    <SortableDroppableGroup key={group.id} group={group}>
                      {({ attributes, listeners }) => (
                        <>
                          <div
                            className="ui-nb-group"
                            style={
                              {
                                "--gc": group.color || DEFAULT_GROUP_COLOR,
                              } as React.CSSProperties
                            }
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <button
                                type="button"
                                className="cursor-grab active:cursor-grabbing text-[var(--ui-fg-2)] opacity-60 hover:opacity-100"
                                title="Sposta cartella"
                                {...attributes}
                                {...listeners}
                              >
                                <GripVertical size={14} />
                              </button>

                              <button
                                type="button"
                                onClick={() => toggleGroupCollapse(groupName)}
                                className="flex items-center gap-2 min-w-0 text-left"
                              >
                                <FolderOpen size={13} className="shrink-0" />
                                <span className="truncate">{groupName}</span>
                                <span className="text-[var(--ui-fg-2)]">
                                  {groupItems.length}
                                </span>
                              </button>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {groupName.trim().toLowerCase() !== "generale" && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteGroup(group);
                                  }}
                                  className="rounded p-1 text-[var(--ui-fg-2)] opacity-60 hover:opacity-100 hover:bg-[color-mix(in_srgb,var(--st-danger)_12%,transparent)] hover:text-[var(--st-danger)]"
                                  title="Elimina cartella"
                                  aria-label={`Elimina cartella ${groupName}`}
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openGroupEditor(group);
                                }}
                                className="rounded p-1 text-[var(--ui-fg)]/65 hover:bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] hover:text-[var(--ui-link)]"
                                title="Modifica nome e colore cartella"
                              >
                                <Pencil size={14} />
                              </button>

                              <button
                                type="button"
                                onClick={() => toggleGroupCollapse(groupName)}
                                className="rounded p-1 text-[var(--ui-fg)]/70 hover:bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] hover:text-[var(--ui-link)]"
                              >
                                {isCollapsed ? (
                                  <ChevronRight size={14} />
                                ) : (
                                  <ChevronDown size={14} />
                                )}
                              </button>
                            </div>
                          </div>

                          {!isCollapsed &&
                            groupItems.map((note) => {
                              const isActive = note.id === activeNoteId;

                              return (
                                <SortableTabItem
                                  key={note.id}
                                  note={note}
                                  isActive={isActive}
                                >
                                  {({ attributes, listeners, isDragging }) => (
                                    <div
                                      onMouseEnter={() =>
                                        setHoveredNoteId(note.id)
                                      }
                                      onMouseLeave={() =>
                                        setHoveredNoteId((prev) =>
                                          prev === note.id ? null : prev,
                                        )
                                      }
                                      className={`mx-2 my-1 rounded-md border px-2.5 py-2 transition ${
                                        isDragging
                                          ? "border-[var(--ui-link)] bg-[var(--ui-card)] shadow-[var(--shadow-lg)]"
                                          : isActive
                                            ? "ui-nb-tab-active border-[var(--ui-link)] bg-[var(--ui-card)] text-[var(--ui-fg)] shadow-[var(--shadow-card)]"
                                            : "border-transparent bg-transparent text-[var(--ui-fg)] hover:border-[var(--border)] hover:bg-[var(--ui-card)]"
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <button
                                          type="button"
                                          className="mt-0.5 flex h-9 w-6 shrink-0 cursor-grab items-center justify-center rounded text-[var(--ui-fg-2)] opacity-50 transition hover:opacity-100 hover:text-[var(--ui-link)] active:cursor-grabbing"
                                          title="Sposta tab"
                                          {...attributes}
                                          {...listeners}
                                        >
                                          <GripVertical size={14} />
                                        </button>

                                        <div
                                          role="button"
                                          tabIndex={0}
                                          onClick={() =>
                                            setActiveNoteId(note.id)
                                          }
                                          onKeyDown={(e) => {
                                            if (
                                              e.key === "Enter" ||
                                              e.key === " "
                                            ) {
                                              e.preventDefault();
                                              setActiveNoteId(note.id);
                                            }
                                          }}
                                          className="flex-1 min-w-0 text-left cursor-pointer"
                                        >
                                          <div className="flex items-center gap-2">
                                            {hoveredNoteId === note.id ? (
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  togglePinNote(note);
                                                }}
                                                className={`shrink-0 rounded p-0.5 transition ${
                                                  note.is_pinned
                                                    ? "text-[var(--ui-meta-honey)] hover:opacity-80"
                                                    : "text-[var(--ui-fg-2)] hover:text-[var(--ui-meta-honey)]"
                                                }`}
                                                title={
                                                  note.is_pinned
                                                    ? "Rimuovi pin personale"
                                                    : "Metti in alto per me"
                                                }
                                              >
                                                <Pin size={13} />
                                              </button>
                                            ) : note.note_type === "todo" ? (
                                              <CheckSquare
                                                size={13}
                                                className={`${getNoteOwnershipIconClass(note)} shrink-0`}
                                              />
                                            ) : note.note_type ===
                                              "taskmanager" ? (
                                              <FileText
                                                size={13}
                                                className={`${getNoteOwnershipIconClass(note)} shrink-0`}
                                              />
                                            ) : (
                                              <FileText
                                                size={13}
                                                className={`${getNoteOwnershipIconClass(note)} shrink-0`}
                                              />
                                            )}

                                            <div className="text-sm truncate">
                                              {note.file_name}
                                            </div>

                                            {note.is_pinned && (
                                              <Pin
                                                size={11}
                                                className="text-[var(--ui-meta-honey)] shrink-0"
                                              />
                                            )}
                                          </div>

                                          <div className="ui-meta mt-1 text-[11px] text-[var(--ui-fg-2)] truncate">
                                            {new Date(
                                              note.updated_at,
                                            ).toLocaleString()}
                                          </div>
                                        </div>

                                        {canManageNote(note) && (
                                          <button
                                            type="button"
                                            title={
                                              note.share_mode === "private"
                                                ? "Condividi in sola lettura"
                                                : note.share_mode ===
                                                    "shared_view"
                                                  ? "Condividi in modifica"
                                                  : "Rimuovi condivisione"
                                            }
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              toggleShareNote(note);
                                            }}
                                            disabled={
                                              shareLoadingId === note.id
                                            }
                                            className={`mt-0.5 h-8 w-8 shrink-0 rounded flex items-center justify-center transition ${
                                              note.share_mode === "shared_view"
                                                ? "bg-[color-mix(in_srgb,var(--ui-meta-honey)_14%,transparent)] text-[var(--ui-meta-honey)] hover:bg-[color-mix(in_srgb,var(--ui-meta-honey)_22%,transparent)]"
                                                : note.share_mode ===
                                                    "shared_edit"
                                                  ? "bg-[color-mix(in_srgb,var(--st-ok)_14%,transparent)] text-[var(--st-ok)] hover:bg-[color-mix(in_srgb,var(--st-ok)_22%,transparent)]"
                                                  : "text-[var(--ui-fg-2)] opacity-60 hover:opacity-100 hover:bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] hover:text-[var(--ui-link)]"
                                            } disabled:opacity-50`}
                                          >
                                            <Users size={14} />
                                          </button>
                                        )}

                                        {canManageNote(note) && (
                                          <button
                                            type="button"
                                            title="Elimina"
                                            aria-label={`Elimina ${note.file_name}`}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleDeleteSingleNote(note);
                                            }}
                                            className={`mt-0.5 h-8 w-8 shrink-0 rounded flex items-center justify-center transition text-[var(--ui-fg-2)] hover:bg-[color-mix(in_srgb,var(--st-danger)_12%,transparent)] hover:text-[var(--st-danger)] focus-visible:opacity-100 ${
                                              hoveredNoteId === note.id || isActive
                                                ? "opacity-100"
                                                : "opacity-0"
                                            }`}
                                          >
                                            <Trash2 size={14} />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </SortableTabItem>
                              );
                            })}

                          {!isCollapsed && groupItems.length === 0 && (
                            <div className="mx-2 my-2 rounded border border-dashed border-[var(--ui-divider)] px-3 py-3 text-xs text-[var(--ui-fg)]/35">
                              Gruppo vuoto: trascina qui una nota
                            </div>
                          )}
                        </>
                      )}
                    </SortableDroppableGroup>
                  );
                })}
              </SortableContext>

              {noteGroups.length === 0 && (
                <div className="px-3 py-4 text-xs text-[var(--ui-fg)]/40">
                  Nessun gruppo trovato
                </div>
              )}
            </SortableContext>

            <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
              {draggedNote ? (
                <div className="mx-2 w-[288px] rounded-md border border-[var(--ui-link)] bg-[var(--ui-card)] px-2.5 py-2 text-[var(--ui-fg)] shadow-[var(--shadow-lg)]">
                  <div className="flex items-start gap-2">
                    <div className="mt-0.5 flex h-9 w-6 shrink-0 items-center justify-center rounded text-[var(--ui-link)]">
                      <GripVertical size={14} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {draggedNote.note_type === 'todo' ? (
                          <CheckSquare size={13} className={`${getNoteOwnershipIconClass(draggedNote)} shrink-0`} />
                        ) : (
                          <FileText size={13} className={`${getNoteOwnershipIconClass(draggedNote)} shrink-0`} />
                        )}
                        <div className="truncate text-sm">{draggedNote.file_name}</div>
                        {draggedNote.is_pinned && <Pin size={11} className="shrink-0 text-[var(--ui-meta-honey)]" />}
                      </div>
                      <div className="mt-1 truncate text-[11px] text-[var(--ui-fg)]/45">
                        {new Date(draggedNote.updated_at).toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        </div>
      </aside>

      {editingGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--ui-scrim)] px-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--ui-card)] shadow-[var(--shadow-lg)]">
            <div className="flex items-center justify-between border-b border-[var(--ui-divider)] px-4 py-3">
              <div>
                <div className="text-sm font-bold text-[var(--ui-fg)]">
                  Modifica cartella
                </div>
                <div className="text-[11px] text-[var(--ui-fg)]/45">
                  Rinomina la cartella o scegli un colore
                </div>
              </div>

              <button
                type="button"
                onClick={closeGroupEditor}
                className="rounded p-1 text-[var(--ui-fg)]/60 hover:bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] hover:text-[var(--ui-link)]"
                title="Chiudi"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-5 px-4 py-4">
              <div className="space-y-2">
                <label className="text-[11px] uppercase tracking-wider text-[var(--ui-fg)]/45">
                  Nome cartella
                </label>
                <input
                  value={editingGroupName}
                  onChange={(e) => {
                    setEditingGroupName(e.target.value);
                    setGroupEditError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      saveGroupEditor();
                    }
                  }}
                  className="h-10 w-full rounded bg-[var(--ui-card)] border border-[var(--ui-divider)] px-3 text-sm text-[var(--ui-fg)] outline-none focus:border-[var(--ui-link)]"
                  autoFocus
                />
              </div>

              <div className="space-y-3">
                <label className="text-[11px] uppercase tracking-wider text-[var(--ui-fg)]/45">
                  Colore cartella
                </label>

                <div className="flex items-center gap-3">
                  <div
                    className="h-10 w-10 rounded-lg border border-[var(--border)]"
                    style={{ backgroundColor: editingGroupColor }}
                  />
                  <input
                    type="color"
                    value={editingGroupColor}
                    onChange={(e) => setEditingGroupColor(e.target.value)}
                    className="h-10 w-16 cursor-pointer rounded border border-[var(--ui-divider)] bg-transparent p-1"
                    title="Selettore colore"
                  />
                  <span className="text-xs text-[var(--ui-fg)]/45">
                    {editingGroupColor}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {GROUP_COLOR_PRESETS.map((color) => (
                    <button
                      key={`edit-group-color-${color}`}
                      type="button"
                      onClick={() => setEditingGroupColor(color)}
                      className={`h-7 w-7 rounded-full border transition hover:scale-110 ${
                        editingGroupColor.toLowerCase() === color.toLowerCase()
                          ? "border-[var(--ui-card)] ring-2 ring-[var(--focus-ring)]"
                          : "border-[var(--border)]"
                      }`}
                      style={{ backgroundColor: color }}
                      title={`Colore ${color}`}
                    />
                  ))}
                </div>
              </div>

              {groupEditError && (
                <div className="rounded border border-[var(--st-danger)] px-3 py-2 text-xs text-[var(--st-danger)]">
                  {groupEditError}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--ui-divider)] px-4 py-3">
              <button
                type="button"
                onClick={closeGroupEditor}
                className="h-9 rounded bg-[color-mix(in_srgb,var(--ui-link)_8%,transparent)] px-3 text-sm text-[var(--ui-fg)]/75 hover:bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)] hover:text-[var(--ui-link)]"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={saveGroupEditor}
                className="h-9 rounded bg-[var(--cobalt-500)] px-4 text-sm font-bold text-[var(--paper-100)] hover:bg-[var(--cobalt-400)]"
              >
                Salva
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="ui-nb-dark flex-1 flex flex-col min-w-0">
        <div className="min-h-14 px-4 py-2 bg-[var(--ui-card)] border-b border-[var(--ui-divider)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <input
              disabled={!isOwnerOfActiveNote}
              value={activeNote?.file_name || ""}
              onChange={(e) => {
                if (!activeNote) return;
                const newName = e.target.value;

                setNotes((prev) =>
                  prev.map((note) =>
                    note.id === activeNote.id
                      ? { ...note, file_name: newName }
                      : note,
                  ),
                );
              }}
              onBlur={(e) => {
                if (!activeNote || !isOwnerOfActiveNote) return;
                const trimmed = e.target.value.trim() || "untitled";
                persistNote(activeNote.id, { file_name: trimmed });
              }}
              className={`bg-transparent outline-none text-sm text-[var(--ui-fg)] font-semibold min-w-0 max-w-[420px] border rounded px-2 py-1 ${
                isOwnerOfActiveNote
                  ? "border-transparent focus:border-[var(--border)]"
                  : "border-transparent opacity-60 cursor-not-allowed"
              }`}
            />

            <span className="ui-meta text-xs text-[var(--ui-fg-2)] truncate">
              {activeNote?.group_name || "Generale"}
            </span>

            <select
              value={activeNote?.note_type || "text"}
              onChange={(e) => changeNoteType(e.target.value as NoteType)}
              disabled={!isOwnerOfActiveNote}
              className="h-8 rounded-[var(--radius-pill)] border border-[var(--ui-field-border)] bg-[var(--ui-card)] px-3 text-xs text-[var(--ui-fg)] outline-none focus:border-[var(--ui-link)]"
              aria-label="Tipo di nota"
            >
              <option value="text">Nota testuale</option>
              <option value="todo">To do</option>
              <option value="taskmanager">TaskManager</option>
            </select>

            {activeNote?.note_type === "taskmanager" && <TaskManagerHelp />}

            <span className="ui-meta text-xs text-[var(--ui-fg-2)] truncate">
              {activeNote?.updated_at
                ? `Ultima modifica: ${new Date(activeNote.updated_at).toLocaleString()}`
                : ""}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleManualSave}
              disabled={
                !activeNote || !canEditActiveNote || saveStatus === "saving"
              }
              className={`ui-btn ui-btn-sm ${
                hasUnsavedChanges ? "ui-btn-primary" : "ui-btn-ghost"
              }`}
            >
              {saveStatus === "saving"
                ? "Salvataggio..."
                : hasUnsavedChanges
                  ? activeNote?.note_type === "taskmanager" && isOwnerOfActiveNote
                    ? "Salva e aggiorna ticket"
                    : "Salva modifiche"
                  : "Salvato"}
            </button>
            {activeNote?.note_type === "taskmanager" && (
              <>
                <button
                  type="button"
                  onClick={handleScanTaskManager}
                  className="ui-btn ui-btn-sm ui-btn-ghost"
                >
                  Scansiona testo
                </button>

                <button
                  type="button"
                  onClick={() => handleUpdateMatchedTickets()}
                  disabled={
                    !isOwnerOfActiveNote ||
                    updateStatus === "updating"
                  }
                  className={`ui-btn ui-btn-sm ${
                    updateStatus === "error" ? "ui-btn-danger-solid" : "ui-btn-ink"
                  }`}
                >
                  {updateStatus === "updating"
                    ? "Aggiornamento..."
                    : updateStatus === "done"
                      ? "Aggiornato"
                      : updateStatus === "error"
                        ? "Errore"
                        : "Aggiorna ticket"}
                </button>
              </>
            )}
          </div>
        </div>

        {pendingRemote && pendingRemote.noteId === activeNoteId && (
          <div
            role="status"
            className="flex flex-wrap items-center gap-3 border-b border-[var(--ui-divider)] bg-[color-mix(in_srgb,var(--honey-300)_14%,var(--ui-card))] px-4 py-2 text-sm text-[var(--ui-fg)]"
          >
            <span className="ui-dot" data-tone="warn" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              Questa nota è stata modificata da un&apos;altra parte (
              {new Date(pendingRemote.updatedAt).toLocaleTimeString("it-IT", {
                hour: "2-digit",
                minute: "2-digit",
              })}
              ). Hai modifiche non salvate: se salvi, sostituisci la versione
              arrivata.
            </span>
            <button
              type="button"
              className="ui-btn ui-btn-sm ui-btn-ink"
              onClick={applicaVersioneRemota}
            >
              Carica la versione aggiornata
            </button>
            <button
              type="button"
              className="ui-btn ui-btn-sm ui-btn-ghost"
              onClick={() => setPendingRemote(null)}
            >
              Tieni la mia
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 flex bg-[var(--ui-card)] ui-nb-body">
          {activeNote?.note_type === "todo" ? (
            <div className="flex-1 min-w-0 overflow-auto p-5">
              <div className="mb-4">
                <button
                  type="button"
                  onClick={addTodoItem}
                  disabled={!canEditActiveNote}
                  className="ui-btn ui-btn-sm ui-btn-ink"
                >
                  <Plus size={14} />
                  Aggiungi attività
                </button>
              </div>

              <div className="space-y-2">
                {(activeNote.todo_items || []).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 bg-[var(--bg)] border border-[var(--ui-divider)] rounded px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => toggleTodoItem(item.id)}
                      disabled={!canEditActiveNote}
                      className="text-[var(--ui-fg)]/80 hover:text-[var(--ui-link)] shrink-0"
                    >
                      {item.done ? (
                        <CheckSquare size={18} className="text-[var(--st-ok)]" />
                      ) : (
                        <Square size={18} />
                      )}
                    </button>

                    <input
                      value={item.text}
                      onChange={(e) =>
                        changeTodoItemText(item.id, e.target.value)
                      }
                      placeholder="Scrivi attività..."
                      disabled={!canEditActiveNote}
                      className={`flex-1 bg-transparent outline-none text-sm ${
                        item.done ? "line-through text-[var(--ui-fg)]/40" : "text-[var(--ui-fg)]"
                      }`}
                    />

                    <button
                      type="button"
                      onClick={() => deleteTodoItem(item.id)}
                      disabled={!canEditActiveNote}
                      className="text-[var(--ui-fg)]/60 hover:text-[var(--st-danger)] shrink-0"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}

                {(activeNote.todo_items || []).length === 0 && (
                  <div className="text-sm text-[var(--ui-fg)]/40">
                    Nessuna attività presente
                  </div>
                )}
              </div>
            </div>
          ) : activeNote?.note_type === "taskmanager" ? (
            <>
              <div
                ref={gutterRef}
                aria-hidden="true"
                className="ui-nb-gutter"
              >
                {lineNumbers.map((n) => (
                  <div key={n} className="leading-7 h-7">
                    {n}
                  </div>
                ))}
              </div>

              <div className="flex-1 min-w-0 relative">
                <div className="h-full pr-0">
                  <textarea
                    ref={editorRef}
                    value={editorValue}
                    onChange={(e) => handleEditorChange(e.target.value)}
                    onKeyDown={handleEditorKeyDown}
                    onBlur={handleEditorBlur}
                    onClick={updateCursorPosition}
                    onKeyUp={updateCursorPosition}
                    onSelect={updateCursorPosition}
                    onScroll={syncGutterScroll}
                    spellCheck={false}
                    wrap="off"
                    readOnly={!canEditActiveNote}
                    className={`ui-nb-textarea ${
                      !canEditActiveNote ? "opacity-80 cursor-not-allowed" : ""
                    }`}
                    placeholder={`Esempio:
- @Esselunga #TAG123 (IN LAVORAZIONE) "Errore login checkout" [perc: 50] (coll: 12/08/2025) (prod: 20/08/2025)
Analisi iniziale completata
Questa parte viene ignorata // nota interna da ignorare //

- @Sika #TAG456 (IN STAND-BY) "Dashboard KPI Vendite" [perc: 80]
Altra nota`}
                    style={{ tabSize: 2 }}
                  />
                </div>

                <div
                  className={`absolute top-0 right-0 h-full transition-all duration-300 ease-in-out ${
                    showScanPanel ? "w-[420px]" : "w-0"
                  }`}
                >
                  <div
                    className={`absolute left-0 top-1/2 -translate-y-1/2 -translate-x-full`}
                  >
                    <button
                      type="button"
                      onClick={() => setShowScanPanel((prev) => !prev)}
                      className="h-28 w-8 rounded-l-md border border-r-0 border-[var(--ui-divider)] bg-[var(--ui-sunken)] hover:bg-[color-mix(in_srgb,var(--ui-link)_12%,transparent)] text-[var(--ui-fg)]/70 hover:text-[var(--ui-link)] text-[11px] tracking-wide uppercase flex items-center justify-center"
                      title={
                        showScanPanel
                          ? "Nascondi risultato scansione"
                          : "Mostra risultato scansione"
                      }
                    >
                      <span className="[writing-mode:vertical-rl] rotate-180 select-none">
                        Scan
                      </span>
                    </button>
                  </div>

                  <div
                    className={`h-full border-l border-[var(--ui-divider)] bg-[var(--ui-sunken)] overflow-hidden ${
                      showScanPanel
                        ? "opacity-100"
                        : "opacity-0 pointer-events-none"
                    } transition-opacity duration-200`}
                  >
                    <div className="h-full overflow-auto p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-bold uppercase tracking-wider text-[var(--ui-fg)]/50">
                          Risultato scansione
                        </div>
                        <div className="text-[11px] uppercase text-[var(--ui-fg)]/40">
                          {scanStatus === "scanning"
                            ? "Scansione..."
                            : scanStatus === "done"
                              ? "Scansione completata"
                              : scanStatus === "error"
                                ? "Errore scansione"
                                : "In attesa"}
                        </div>
                      </div>

                      {taskMatches.length === 0 ? (
                        <div className="text-sm text-[var(--ui-fg)]/40">
                          Nessuna scansione eseguita
                        </div>
                      ) : (
                        taskMatches.map((match, idx) => (
                          <div
                            key={`${match.lineIndex}-${idx}`}
                            className={`rounded border p-3 ${
                              isClienteMismatch(match)
                                ? "border-[var(--ui-meta-honey)] bg-[var(--ui-card)]"
                                : match.valid
                                  ? "border-[var(--st-ok)] bg-[var(--ui-card)]"
                                  : "border-[var(--st-danger)] bg-[var(--ui-card)]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3 mb-2">
                              <div className="text-xs text-[var(--ui-fg)]/50">
                                Riga {match.lineIndex + 1}
                              </div>

                              <div className="flex items-start gap-3">
                                {match.reason && (
                                  <div
                                    className={`mt-2 text-xs ${
                                      isClienteMismatch(match)
                                        ? "text-[var(--ui-meta-honey)]"
                                        : "text-[var(--st-danger)]"
                                    }`}
                                  >
                                    {isClienteMismatch(match) ? "⚠️" : "❌"}{" "}
                                    {match.reason}
                                  </div>
                                )}

                                {isClienteMismatch(match) &&
                                isOwnerOfActiveNote ? (
                                  <button
                                    type="button"
                                    onClick={() => handleFixCliente(match)}
                                    disabled={
                                      fixingClienteKey ===
                                      `${match.lineIndex}-${match.queryValue || match.matchedTicket?.id}`
                                    }
                                    className="ui-btn ui-btn-sm ui-btn-primary"
                                  >
                                    {fixingClienteKey ===
                                    `${match.lineIndex}-${match.queryValue || match.matchedTicket?.id}`
                                      ? "Fix in corso..."
                                      : "Fix Cliente"}
                                  </button>
                                ) : !match.matchedTicket &&
                                  isOwnerOfActiveNote ? (
                                  <button
                                    type="button"
                                    title={getCreateTicketTooltip(match)}
                                    onClick={() =>
                                      handleCreateTicketFromMatch(match)
                                    }
                                    disabled={!canCreateTicketFromMatch(match)}
                                    className={`h-7 w-7 rounded flex items-center justify-center text-sm font-bold transition ${
                                      canCreateTicketFromMatch(match)
                                        ? "bg-[var(--st-ok)] text-[var(--cobalt-900)] hover:opacity-90"
                                        : "bg-[color-mix(in_srgb,var(--ui-link)_8%,transparent)] text-[var(--ui-fg)]/40 cursor-not-allowed"
                                    }`}
                                  >
                                    +
                                  </button>
                                ) : null}
                              </div>
                            </div>

                            {match.avvisi && match.avvisi.length > 0 && (
                              <ul className="mb-2 space-y-0.5 text-xs text-[var(--ui-meta-honey)]">
                                {match.avvisi.map((a) => (
                                  <li key={a}>⚠️ {a}</li>
                                ))}
                              </ul>
                            )}

                            {match.matchedTicket && (
                              <div
                                className={`mt-2 mb-3 text-xs ${
                                  isClienteMismatch(match)
                                    ? "text-[var(--ui-meta-honey)]"
                                    : "text-[var(--st-ok)]"
                                }`}
                              >
                                {isClienteMismatch(match)
                                  ? ""
                                  : "✅ Ticket Trovato"}
                              </div>
                            )}

                            <div className="space-y-1 text-sm text-[var(--ui-fg)]">
                              <div>
                                <strong>Cliente:</strong>{" "}
                                {match.clientName || "-"}
                              </div>
                              <div>
                                <strong>Titolo:</strong>{" "}
                                {match.title?.trim() ||
                                  match.matchedTicket?.titolo?.trim() ||
                                  "-"}
                              </div>
                              <div>
                                <strong>Tag:</strong> {match.tag || "-"}
                              </div>
                              <div>
                                <strong>Stato:</strong>{" "}
                                {match.inLavorazioneOggi
                                  ? "In lavorazione oggi"
                                  : match.stato || "-"}
                              </div>
                              <div>
                                <strong>Match su:</strong>{" "}
                                {match.queryField || "-"}
                              </div>
                              <div>
                                <strong>Valore:</strong>{" "}
                                {match.queryValue || "-"}
                              </div>
                            </div>

                            <div className="mt-3 text-xs text-[var(--ui-fg)]/80 space-y-1">
                              <div>
                                <strong>Percentuale:</strong>{" "}
                                {match.percentuale_avanzamento ?? "-"}
                              </div>
                              <div>
                                <strong>Collaudo:</strong>{" "}
                                {match.rilascio_in_collaudo || "-"}
                              </div>
                              <div>
                                <strong>Produzione:</strong>{" "}
                                {match.rilascio_in_produzione || "-"}
                              </div>
                            </div>

                            {match.note && (
                              <div className="mt-2 text-xs text-[var(--ui-fg)]/70 whitespace-pre-wrap">
                                <strong>Note:</strong> {match.note}
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : !showPreview ? (
            <>
              <div
                ref={gutterRef}
                aria-hidden="true"
                className="ui-nb-gutter"
              >
                {lineNumbers.map((n) => (
                  <div key={n} className="leading-7 h-7">
                    {n}
                  </div>
                ))}
              </div>

              <div className="flex-1 min-w-0 relative">
                <textarea
                  ref={editorRef}
                  value={editorValue}
                  onChange={(e) => handleEditorChange(e.target.value)}
                  onKeyDown={handleEditorKeyDown}
                  onBlur={handleEditorBlur}
                  onClick={updateCursorPosition}
                  onKeyUp={updateCursorPosition}
                  onSelect={updateCursorPosition}
                  onScroll={syncGutterScroll}
                  spellCheck={false}
                  wrap="off"
                  readOnly={!canEditActiveNote}
                  className={`ui-nb-textarea ${
                    !canEditActiveNote ? "opacity-80 cursor-not-allowed" : ""
                  }`}
                  placeholder="Scrivi qui le tue note..."
                  style={{ tabSize: 2 }}
                />

                {/* Dropdown menzioni @ */}
                {mentionState && mentionCandidates.length > 0 && (
                  <div
                    className="absolute z-50 w-72 overflow-hidden rounded-lg border border-[var(--ui-divider)] bg-[var(--bg)] shadow-2xl"
                    style={{
                      top: Math.max(
                        8,
                        cursorInfo.line * 28 +
                          20 -
                          (editorRef.current?.scrollTop ?? 0)
                      ),
                      left: 16,
                    }}
                  >
                    <div className="border-b border-[var(--ui-divider)] px-3 py-2 text-[11px] font-bold uppercase tracking-widest text-[var(--ui-fg)]/40">
                      Menziona utente
                    </div>

                    {mentionCandidates.map((utente, i) => (
                      <button
                        key={utente.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          insertMention(utente);
                        }}
                        onMouseEnter={() => setMentionIndex(i)}
                        className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors ${
                          i === mentionIndex
                            ? "bg-[var(--cobalt-500)] text-[var(--paper-100)]"
                            : "text-[var(--ui-fg)]/80 hover:bg-[color-mix(in_srgb,var(--ui-link)_10%,transparent)]"
                        }`}
                      >
                        <AtSign size={13} className="shrink-0 opacity-60" />
                        <span className="truncate">{utente.nome}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="ui-nb-preview flex-1 overflow-auto">
              {currentEditorContent || "Nessun contenuto"}
            </div>
          )}
        </div>

        <div
          className="ui-nb-status"
          data-state={saveStatus}
        >
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1">
              <Cloud size={12} />
              {saveStatus === "saving"
                ? "Salvataggio…"
                : saveStatus === "error"
                  ? "Salvataggio non riuscito"
                  : "Salvato"}
            </span>
            <span>
              {activeNote?.note_type === "todo"
                ? "Nota to do"
                : activeNote?.note_type === "taskmanager"
                  ? "Task"
                  : "Testo semplice"}
            </span>
            {activeNote?.note_type === "taskmanager" && (
              <span>
                {updateStatus === "updating"
                  ? "Aggiornamento ticket…"
                  : updateStatus === "done"
                    ? "Ticket aggiornati"
                    : updateStatus === "error"
                      ? "Aggiornamento con errori"
                      : "Pronto"}
              </span>
            )}
          </div>

          <div className="flex items-center gap-4">
            {activeNote?.note_type === "text" ||
            activeNote?.note_type === "taskmanager" ? (
              <span>
                Riga {cursorInfo.line}, Col {cursorInfo.col}
              </span>
            ) : (
              <span>{activeNote?.todo_items?.length || 0} attività</span>
            )}

            {activeNote?.note_type === "taskmanager" ? (
              <div className="flex items-center gap-3 text-[11px]">
                <span className="flex items-center gap-1.5" title="Ticket trovati e validi">
                  <span className="ui-dot" data-tone="ok" aria-hidden="true" />
                  {matchStats.matched} trovati
                </span>
                <span className="flex items-center gap-1.5" title="Ticket con problemi">
                  <span className="ui-dot" data-tone="warn" aria-hidden="true" />
                  {matchStats.issues} da verificare
                </span>
                <span className="flex items-center gap-1.5" title="Nessun ticket trovato">
                  <span className="ui-dot" data-tone="danger" aria-hidden="true" />
                  {matchStats.noMatch} non trovati
                </span>
              </div>
            ) : (
              <span>{allTickets.length} ticket caricati</span>
            )}
          </div>
        </div>
      </main>
    </div>
    </div>
  );
}
