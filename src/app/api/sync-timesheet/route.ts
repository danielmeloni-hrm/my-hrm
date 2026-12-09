import { NextResponse } from "next/server";
import { google, type calendar_v3 } from "googleapis";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// ---------------------------------------------------------------------------
// Configurazione
// ---------------------------------------------------------------------------

const TIMEZONE = "Europe/Rome";

// Finestra sincronizzata di default (rispetto a oggi, ora italiana).
// Per un recupero dello storico: /api/sync-timesheet?from=2026-01-01&to=2026-03-31
const DEFAULT_DAYS_BACK = 365;
const DEFAULT_DAYS_FORWARD = 31;

const UPSERT_CHUNK = 500;
const DELETE_CHUNK = 100;
const SELECT_PAGE = 1000;

// Calendario Google di ogni risorsa.
// Il nome della risorsa deve coincidere con quello già usato in timesheet_events.
const CALENDARI_RISORSE: { risorsa: string; calendarId: string }[] = [
  {
    risorsa: "Alessandro Grazzani",
    calendarId:
      "fb0302144ba6e49513215723e5907a623e5bd82f62b9c2dcf6e1bac178b055b2@group.calendar.google.com",
  },
  {
    risorsa: "Andrea Macetti",
    calendarId:
      "c1aa62b60b56c6bfe8466dc9862f49de34d0c693e4e346b5092e7571a53b8fec@group.calendar.google.com",
  },
  {
    risorsa: "Simona Derrico",
    calendarId:
      "af61f9bf9ecda766d89b498e4e324b931836e851055d67fa651b22e8dcdf6748@group.calendar.google.com",
  },
  {
    risorsa: "Simone Gritti",
    calendarId:
      "2da0e32f92182e73bb02f2e62a189dbdb7f92959380a8ecb9c8b53b1b0046716@group.calendar.google.com",
  },
  {
    risorsa: "Daniel Meloni",
    calendarId:
      "78c3e504efec7ff207ec25d1766496eb8f674ba439ad533220d31c8a725d2ad7@group.calendar.google.com",
  },
  {
    risorsa: "Alice Cuccia",
    calendarId:
      "9954f5d22aa61704a3e440b5b4e00c1d0a525beea94f1eb2d2b5ed702f581bdb@group.calendar.google.com",
  },
  {
    risorsa: "Andreamaria Dobre",
    calendarId:
      "4cae2faaa0e924ccde2fe937734ee4a5362cb8a3cba6ad957ec047e2d36a89b8@group.calendar.google.com",
  },
];

// ---------------------------------------------------------------------------
// Tipi
// ---------------------------------------------------------------------------

type ClienteRow = {
  id: string;
  nome: string;
};

type TimesheetRow = {
  id_attivita: string;
  id_evento: string;
  titolo: string | null;
  cliente: string | null;
  id_cliente: string | null;
  tipo_attivita: string | null;
  attivita: string | null;
  attivita_json: string[];
  data_inizio: string | null;
  ora_inizio: string | null;
  data_fine: string | null;
  ora_fine: string | null;
  durata_minuti: number;
  durata_ore: number;
  risorsa: string;
  updated_at: string;
};

type EsitoRisorsa = {
  risorsa: string;
  eventiLetti: number;
  importati: number;
  saltati: number;
  eliminati: number;
  errore: string | null;
};

// ---------------------------------------------------------------------------
// Parsing del titolo (invariato rispetto all'import da CSV)
// "Cliente - Tipo - Attività1 | Attività2"
// ---------------------------------------------------------------------------

function extractActivityInfo(titolo: string) {
  const cleanTitle = titolo.trim();

  if (!cleanTitle) {
    return {
      cliente: null,
      tipoAttivita: null,
      attivita: null,
    };
  }

  const parts = cleanTitle
    .split("-")
    .map((p) => p.trim())
    .filter(Boolean);

  const cliente = parts[0] ?? null;

  if (parts.length >= 3) {
    return {
      cliente,
      tipoAttivita: parts[1],
      attivita: parts.slice(2).join(" - "),
    };
  }

  if (parts.length === 2) {
    const secondPart = parts[1];
    const firstSpace = secondPart.indexOf(" ");

    if (firstSpace > 0) {
      return {
        cliente,
        tipoAttivita: secondPart.substring(0, firstSpace).trim(),
        attivita: secondPart.substring(firstSpace + 1).trim() || null,
      };
    }

    return {
      cliente,
      tipoAttivita: secondPart,
      attivita: null,
    };
  }

  return {
    cliente,
    tipoAttivita: null,
    attivita: null,
  };
}

function buildAttivitaJson(attivita: string | null): string[] {
  if (!attivita) return [];

  return attivita
    .split("|")
    .map((item) => item.trim())
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// Date (sempre in ora italiana, il server Vercel gira in UTC)
// ---------------------------------------------------------------------------

const romeFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function toRomeParts(date: Date) {
  const parts = romeFormatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  return {
    data: `${get("year")}-${get("month")}-${get("day")}`,
    ora: `${get("hour")}:${get("minute")}`,
  };
}

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function addDays(dateKey: string, days: number) {
  const d = new Date(`${dateKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function resolveWindow(searchParams: URLSearchParams) {
  const today = toRomeParts(new Date()).data;

  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");

  const from =
    fromParam && DATE_KEY_REGEX.test(fromParam)
      ? fromParam
      : addDays(today, -DEFAULT_DAYS_BACK);

  const to =
    toParam && DATE_KEY_REGEX.test(toParam)
      ? toParam
      : addDays(today, DEFAULT_DAYS_FORWARD);

  return {
    from,
    to,
    // Margine di un giorno per coprire la differenza UTC / ora italiana:
    // gli eventi vengono poi filtrati sulla data italiana.
    timeMin: new Date(`${addDays(from, -1)}T00:00:00Z`).toISOString(),
    timeMax: new Date(`${addDays(to, 2)}T00:00:00Z`).toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Google Calendar
// ---------------------------------------------------------------------------

async function fetchCalendarEvents(
  calendar: calendar_v3.Calendar,
  calendarId: string,
  timeMin: string,
  timeMax: string
) {
  const items: calendar_v3.Schema$Event[] = [];
  let pageToken: string | undefined;

  do {
    const response = await calendar.events.list({
      calendarId,
      timeMin,
      timeMax,
      singleEvents: true,
      orderBy: "startTime",
      maxResults: 2500,
      pageToken,
    });

    items.push(...(response.data.items ?? []));
    pageToken = response.data.nextPageToken ?? undefined;
  } while (pageToken);

  return items;
}

function eventToRow(
  event: calendar_v3.Schema$Event,
  risorsa: string,
  clientiMap: Map<string, string>,
  from: string,
  to: string,
  updatedAt: string
): TimesheetRow | null {
  if (event.status === "cancelled") return null;
  if (!event.id) return null;

  // Gli eventi "tutto il giorno" hanno solo start.date: non hanno una durata in ore
  const startRaw = event.start?.dateTime;
  const endRaw = event.end?.dateTime;
  if (!startRaw || !endRaw) return null;

  const start = new Date(startRaw);
  const end = new Date(endRaw);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;

  const durataMinuti = Math.round((end.getTime() - start.getTime()) / 60000);
  if (durataMinuti <= 0) return null;

  const inizio = toRomeParts(start);
  const fine = toRomeParts(end);

  // Solo eventi che iniziano nella finestra (data italiana)
  if (inizio.data < from || inizio.data > to) return null;

  const titolo = (event.summary ?? "").trim();
  const { cliente, tipoAttivita, attivita } = extractActivityInfo(titolo);

  const idCliente = cliente
    ? clientiMap.get(cliente.toLowerCase()) ?? null
    : null;

  return {
    id_attivita: `${event.id}_${risorsa}`,
    id_evento: event.id,
    titolo: titolo || null,
    cliente,
    id_cliente: idCliente,
    tipo_attivita: tipoAttivita,
    attivita,
    attivita_json: buildAttivitaJson(attivita),
    data_inizio: inizio.data,
    ora_inizio: inizio.ora,
    data_fine: fine.data,
    ora_fine: fine.ora,
    durata_minuti: durataMinuti,
    durata_ore: Math.round((durataMinuti / 60) * 100) / 100,
    risorsa,
    updated_at: updatedAt,
  };
}

// ---------------------------------------------------------------------------
// Supabase
// ---------------------------------------------------------------------------

function chunk<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size));
  }
  return result;
}

async function upsertRows(rows: TimesheetRow[]) {
  for (const part of chunk(rows, UPSERT_CHUNK)) {
    const { error } = await supabaseAdmin
      .from("timesheet_events")
      .upsert(part, { onConflict: "id_attivita" });

    if (error) throw new Error(`Upsert timesheet_events: ${error.message}`);
  }
}

// id_attivita già presenti in tabella per la risorsa nella finestra (paginato)
async function fetchExistingIds(risorsa: string, from: string, to: string) {
  const ids: string[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabaseAdmin
      .from("timesheet_events")
      .select("id_attivita")
      .eq("risorsa", risorsa)
      .gte("data_inizio", from)
      .lte("data_inizio", to)
      .order("id_attivita", { ascending: true })
      .range(offset, offset + SELECT_PAGE - 1);

    if (error) throw new Error(`Lettura timesheet_events: ${error.message}`);

    const page = (data ?? []) as { id_attivita: string | null }[];
    for (const row of page) {
      if (row.id_attivita) ids.push(row.id_attivita);
    }

    if (page.length < SELECT_PAGE) break;
    offset += SELECT_PAGE;
  }

  return ids;
}

async function deleteRows(ids: string[]) {
  for (const part of chunk(ids, DELETE_CHUNK)) {
    const { error } = await supabaseAdmin
      .from("timesheet_events")
      .delete()
      .in("id_attivita", part);

    if (error) throw new Error(`Eliminazione timesheet_events: ${error.message}`);
  }
}

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return "Errore sconosciuto";
  }
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function GET(req: Request) {
  // Se CRON_SECRET è impostato, Vercel Cron invia "Authorization: Bearer <CRON_SECRET>"
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  }

  if (!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || !process.env.GOOGLE_PRIVATE_KEY) {
    return NextResponse.json(
      { error: "Variabili Google mancanti" },
      { status: 500 }
    );
  }

  const { searchParams } = new URL(req.url);
  const { from, to, timeMin, timeMax } = resolveWindow(searchParams);

  if (from > to) {
    return NextResponse.json(
      { error: "Il parametro 'from' deve essere precedente a 'to'" },
      { status: 400 }
    );
  }

  const { data: clienti, error: clientiError } = await supabaseAdmin
    .from("clienti")
    .select("id,nome");

  if (clientiError) {
    return NextResponse.json(clientiError, { status: 500 });
  }

  const clientiMap = new Map(
    ((clienti ?? []) as ClienteRow[])
      .filter((c) => c?.id && c.nome?.trim())
      .map((cliente) => [cliente.nome.trim().toLowerCase(), cliente.id])
  );

  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      private_key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    },
    scopes: ["https://www.googleapis.com/auth/calendar.readonly"],
  });

  const calendar = google.calendar({ version: "v3", auth });
  const updatedAt = new Date().toISOString();

  const esiti: EsitoRisorsa[] = [];
  let clientiNonTrovati = 0;

  for (const { risorsa, calendarId } of CALENDARI_RISORSE) {
    const esito: EsitoRisorsa = {
      risorsa,
      eventiLetti: 0,
      importati: 0,
      saltati: 0,
      eliminati: 0,
      errore: null,
    };

    try {
      const events = await fetchCalendarEvents(calendar, calendarId, timeMin, timeMax);
      esito.eventiLetti = events.length;

      const rowsMap = new Map<string, TimesheetRow>();
      for (const event of events) {
        const row = eventToRow(event, risorsa, clientiMap, from, to, updatedAt);
        if (row) rowsMap.set(row.id_attivita, row);
      }

      const rows = Array.from(rowsMap.values());
      esito.saltati = events.length - rows.length;

      await upsertRows(rows);
      esito.importati = rows.length;
      clientiNonTrovati += rows.filter((r) => r.cliente && !r.id_cliente).length;

      // Allineamento: nella finestra restano solo gli eventi presenti ora sul calendario
      // (rimuove eventi cancellati/spostati e righe del vecchio import da CSV).
      // Si arriva qui solo se lettura del calendario e upsert sono andati a buon fine.
      const validi = new Set(rows.map((r) => r.id_attivita));
      const esistenti = await fetchExistingIds(risorsa, from, to);
      const obsoleti = esistenti.filter((id) => !validi.has(id));

      await deleteRows(obsoleti);
      esito.eliminati = obsoleti.length;
    } catch (error: unknown) {
      esito.errore = errorMessage(error);
      console.error(`Sync timesheet ${risorsa}:`, error);
    }

    esiti.push(esito);
  }

  const tuttiFalliti = esiti.every((e) => e.errore);

  return NextResponse.json(
    {
      periodo: { from, to },
      importati: esiti.reduce((sum, e) => sum + e.importati, 0),
      eliminati: esiti.reduce((sum, e) => sum + e.eliminati, 0),
      clientiNonTrovati,
      risorse: esiti,
    },
    { status: tuttiFalliti ? 500 : 200 }
  );
}
