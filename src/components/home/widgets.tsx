"use client";

import Link from "next/link";
import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, CheckCircle2, Inbox } from "lucide-react";
import NoteWidget from "./NoteWidget";
import RigaTicket, { type TonoRiga } from "./RigaTicket";
import {
  CodeLavoro,
  KpiRiepilogo,
  PrioritaOggi,
  ProssimiRilasci,
  TodoOggi,
  type Ambito,
} from "./HomeOverview";
import JobMonitorWidget from "@/components/widget/JobMonitorWidget";
import StatoSistemaWidget from "@/components/widget/StatoSistemaWidget";
import LinkRapidiWidget from "@/components/widget/LinkRapidiWidget";
import {
  getCaricoTeam,
  getDistribuzioneStati,
  getGiorniAttesaBusiness,
  getGiorniFermo,
  getMotiviNotifica,
  getPingInfo,
  getProssimeScadenze,
  getSlaInfo,
  getTempiRisoluzione,
  isBloccatoDaBusiness,
  isPingScaduto,
  isTicketAperto,
  isTicketChiuso,
  isTicketFermo,
  isTicketUrgente,
  filtraTicketCard,
  valoreCampoCard,
  etichettaCampoCard,
  type HomeWidgetId,
  type TicketLike,
  type CustomCardConfig,
} from "@/lib/home-widgets";

export type HomeData = {
  /** Ticket già filtrati dalla pagina (I miei / Tutto il team e Cliente). */
  tickets: TicketLike[];
  profili: TicketLike[];
  userId: string | null;
  /** Ambito scelto in alto: serve alle etichette del riepilogo. */
  ambito?: Ambito;
};

type WidgetProps = {
  data: HomeData;
};

/* ------------------------------------------------------------------ */
/* Elementi condivisi                                                  */
/* ------------------------------------------------------------------ */

function WidgetEmpty({ testo }: { testo: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
      <CheckCircle2 size={28} className="text-[color-mix(in_srgb,var(--st-ok)_55%,transparent)]" aria-hidden />
      <p className="m-0 text-[13px] text-[var(--ui-fg-2)]">
        {testo}
      </p>
    </div>
  );
}

function TicketRow({
  ticket,
  badge,
  badgeTone = "slate",
}: {
  ticket: TicketLike;
  badge?: string;
  badgeTone?: "slate" | "red" | "amber" | "blue" | "emerald";
}) {
  const toni: Record<string, TonoRiga> = {
    slate: undefined,
    red: "danger",
    amber: "honey",
    blue: "link",
    emerald: "ok",
  };

  return (
    <RigaTicket
      ticket={ticket}
      stato
      badge={badge}
      tono={toni[badgeTone]}
      meta={[ticket.clienti?.nome ?? ""]}
    />
  );
}

/** Come TicketRow, con la nota importante sotto. */
function TicketRowConNota({
  ticket,
  badge,
  badgeTone = "amber",
}: {
  ticket: TicketLike;
  badge?: string;
  badgeTone?: "amber" | "red";
}) {
  return (
    <RigaTicket
      ticket={ticket}
      stato
      badge={badge}
      tono={badgeTone === "red" ? "danger" : "honey"}
      meta={[ticket.clienti?.nome ?? ""]}
      nota={ticket.note_importanti}
    />
  );
}

function ScrollList({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-2">{children}</div>;
}

/* ------------------------------------------------------------------ */
/* Widget                                                              */
/* ------------------------------------------------------------------ */

function AttivitaAssegnate({ data }: WidgetProps) {
  const miei = useMemo(
    () =>
      data.tickets
        .filter(
          (ticket) =>
            isTicketAperto(ticket) &&
            data.userId &&
            String(ticket.assignee ?? "") === data.userId
        )
        .sort(
          (a, b) =>
            (a.numero_priorita ?? 99) - (b.numero_priorita ?? 99) ||
            new Date(a.creato_at ?? 0).getTime() -
              new Date(b.creato_at ?? 0).getTime()
        ),
    [data]
  );

  if (miei.length === 0) {
    return <WidgetEmpty testo="Nessuna attività assegnata" />;
  }

  return (
    <ScrollList>
      {miei.map((ticket) => (
        <TicketRow
          key={ticket.id}
          ticket={ticket}
          badge={ticket.stato ?? undefined}
          badgeTone={ticket.in_lavorazione_ora ? "blue" : "slate"}
        />
      ))}
    </ScrollList>
  );
}

function TicketUrgenti({ data }: WidgetProps) {
  const urgenti = useMemo(
    () =>
      data.tickets
        .filter(isTicketUrgente)
        .sort(
          (a, b) =>
            new Date(a.creato_at ?? 0).getTime() -
            new Date(b.creato_at ?? 0).getTime()
        ),
    [data]
  );

  if (urgenti.length === 0) {
    return <WidgetEmpty testo="Nessun ticket urgente" />;
  }

  return (
    <ScrollList>
      {urgenti.map((ticket) => {
        const giorni = ticket.creato_at
          ? Math.floor(
              (Date.now() - new Date(ticket.creato_at).getTime()) / 86_400_000
            )
          : null;

        return (
          <TicketRow
            key={ticket.id}
            ticket={ticket}
            badge={giorni !== null ? `${giorni}g` : "Alta"}
            badgeTone="red"
          />
        );
      })}
    </ScrollList>
  );
}

function SlaInScadenza({ data }: WidgetProps) {
  const righe = useMemo(() => {
    const now = new Date();

    return data.tickets
      .map((ticket) => ({ ticket, sla: getSlaInfo(ticket, now) }))
      .filter(({ sla }) => sla.scaduto || sla.inScadenza)
      .sort((a, b) => (a.sla.giorniResidui ?? 0) - (b.sla.giorniResidui ?? 0));
  }, [data]);

  if (righe.length === 0) {
    return <WidgetEmpty testo="Nessuno SLA a rischio" />;
  }

  return (
    <ScrollList>
      {righe.map(({ ticket, sla }) => (
        <TicketRow
          key={ticket.id}
          ticket={ticket}
          badge={
            sla.scaduto
              ? `Scaduto ${Math.abs(sla.giorniResidui ?? 0)}g`
              : sla.giorniResidui === 0
                ? "Scade oggi"
                : `${sla.giorniResidui}g`
          }
          badgeTone={sla.scaduto ? "red" : "amber"}
        />
      ))}
    </ScrollList>
  );
}

function AttivitaFerme({ data }: WidgetProps) {
  const ferme = useMemo(() => {
    const now = new Date();

    return data.tickets
      .filter((ticket) => isTicketFermo(ticket, now))
      .map((ticket) => ({ ticket, giorni: getGiorniFermo(ticket, now) ?? 0 }))
      .sort((a, b) => b.giorni - a.giorni);
  }, [data]);

  if (ferme.length === 0) {
    return <WidgetEmpty testo="Tutto in movimento" />;
  }

  return (
    <ScrollList>
      {ferme.map(({ ticket, giorni }) => (
        <TicketRowConNota
          key={ticket.id}
          ticket={ticket}
          badge={`Fermo ${giorni}g`}
          badgeTone={giorni > 90 ? "red" : "amber"}
        />
      ))}
    </ScrollList>
  );
}

function BloccatiBusiness({ data }: WidgetProps) {
  const bloccati = useMemo(() => {
    const now = new Date();

    return data.tickets
      .filter(isBloccatoDaBusiness)
      .map((ticket) => ({
        ticket,
        giorni: getGiorniAttesaBusiness(ticket, now) ?? 0,
      }))
      .sort((a, b) => b.giorni - a.giorni);
  }, [data]);

  if (bloccati.length === 0) {
    return <WidgetEmpty testo="Nessun blocco lato business" />;
  }

  return (
    <ScrollList>
      {bloccati.map(({ ticket, giorni }) => (
        <TicketRow
          key={ticket.id}
          ticket={ticket}
          badge={`Attesa ${giorni}g`}
          badgeTone={giorni > 15 ? "red" : "amber"}
        />
      ))}
    </ScrollList>
  );
}

function UltimoPing({ data }: WidgetProps) {
  const scaduti = useMemo(() => {
    const now = new Date();

    return data.tickets
      .filter((ticket) => isPingScaduto(ticket, now))
      .map((ticket) => ({ ticket, ping: getPingInfo(ticket, now) }))
      .sort((a, b) => {
        // I "mai pingati" vanno in cima, poi i più vecchi.
        if (a.ping.giorniDaUltimoPing === null) return -1;
        if (b.ping.giorniDaUltimoPing === null) return 1;

        return b.ping.giorniDaUltimoPing - a.ping.giorniDaUltimoPing;
      });
  }, [data]);

  if (scaduti.length === 0) {
    return <WidgetEmpty testo="Tutti i ticket sono stati pingati" />;
  }

  return (
    <ScrollList>
      {scaduti.map(({ ticket, ping }) => (
        <TicketRow
          key={ticket.id}
          ticket={ticket}
          badge={
            ping.ultimoPing
              ? ping.ultimoPing.toLocaleDateString("it-IT", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "2-digit",
                })
              : "Mai pingato"
          }
          badgeTone="red"
        />
      ))}
    </ScrollList>
  );
}

function NotificheImportanti({ data }: WidgetProps) {
  const righe = useMemo(
    () =>
      data.tickets
        .map((ticket) => ({ ticket, motivi: getMotiviNotifica(ticket) }))
        .filter(({ motivi }) => motivi.length > 0)
        .sort((a, b) => b.motivi.length - a.motivi.length),
    [data]
  );

  if (righe.length === 0) {
    return <WidgetEmpty testo="Nessuna segnalazione aperta" />;
  }

  return (
    <ScrollList>
      {righe.map(({ ticket, motivi }) => (
        <Link
          key={ticket.id}
          href={`/ticket/${ticket.id}`}
          className="ui-hrow block"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle size={13} className="shrink-0 text-[var(--ui-meta-honey)]" />
            <p className="truncate text-[13px] font-semibold text-[var(--ui-fg)]">
              {ticket.n_tag ? `${ticket.n_tag} — ` : ""}
              {ticket.titolo}
            </p>
          </div>

          <div className="mt-1.5 flex flex-wrap gap-1">
            {motivi.map((motivo) => (
              <span
                key={motivo}
                className="rounded-[var(--radius-md)] bg-[color-mix(in_srgb,var(--st-warn)_12%,transparent)] px-1.5 py-0.5 text-[12px] font-medium text-[var(--ui-meta-honey)]"
              >
                {motivo}
              </span>
            ))}
          </div>
        </Link>
      ))}
    </ScrollList>
  );
}

function ProssimeScadenze({ data }: WidgetProps) {
  const scadenze = useMemo(() => getProssimeScadenze(data.tickets), [data]);

  if (scadenze.length === 0) {
    return <WidgetEmpty testo="Nessun rilascio nei prossimi 14 giorni" />;
  }

  return (
    <ScrollList>
      {scadenze.map((scadenza) => (
        <TicketRow
          key={`${scadenza.ticket.id}-${scadenza.tipo}`}
          ticket={scadenza.ticket}
          badge={`${scadenza.tipo} · ${scadenza.data.toLocaleDateString("it-IT", {
            day: "2-digit",
            month: "2-digit",
          })}`}
          badgeTone={scadenza.tipo === "Produzione" ? "emerald" : "blue"}
        />
      ))}
    </ScrollList>
  );
}

function CaricoTeam({ data }: WidgetProps) {
  const carico = useMemo(
    () => getCaricoTeam(data.tickets, data.profili),
    [data]
  );

  if (carico.length === 0) {
    return <WidgetEmpty testo="Nessun ticket aperto" />;
  }

  const massimo = Math.max(...carico.map((persona) => persona.aperti), 1);

  return (
    <div className="max-h-[360px] space-y-3 overflow-y-auto pr-1">
      {carico.map((persona) => (
        <div key={persona.id} className="space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <span className="truncate text-[13px] font-medium text-[var(--ui-fg)]">
              {persona.nome}
            </span>

            <div className="flex shrink-0 items-center gap-1.5 text-[12px] font-semibold">
              {persona.urgenti > 0 && (
                <span className="rounded-[var(--radius-md)] bg-[color-mix(in_srgb,var(--st-danger)_10%,transparent)] px-1.5 py-0.5 text-[var(--st-danger)]">
                  {persona.urgenti} urg
                </span>
              )}
              {persona.fermi > 0 && (
                <span className="rounded-[var(--radius-md)] bg-[color-mix(in_srgb,var(--st-warn)_12%,transparent)] px-1.5 py-0.5 text-[var(--ui-meta-honey)]">
                  {persona.fermi} fermi
                </span>
              )}
              <span className="text-[var(--ui-fg)]">{persona.aperti}</span>
            </div>
          </div>

          <div className="h-2 overflow-hidden rounded-full bg-[var(--ui-sunken)]">
            <div
              className="h-full rounded-full bg-[var(--cobalt-500)]"
              style={{ width: `${(persona.aperti / massimo) * 100}%` }}
            />
          </div>

          <p className="text-[12px] font-medium text-[var(--ui-fg-2)]">
            Avanzamento medio {persona.avanzamentoMedio}% · {persona.inLavorazione}{" "}
            in lavorazione
          </p>
        </div>
      ))}
    </div>
  );
}

const CHART_COLORS = [
  "#1A3DC2",
  "#2563eb",
  "#7c3aed",
  "#db2777",
  "#dc2626",
  "#ea580c",
  "#ca8a04",
  "#16a34a",
  "#0d9488",
  "#475569",
];

function GraficoStati({ data }: WidgetProps) {
  const distribuzione = useMemo(
    () => getDistribuzioneStati(data.tickets),
    [data]
  );

  if (distribuzione.length === 0) {
    return <WidgetEmpty testo="Nessun dato disponibile" />;
  }

  return (
    <div className="h-[260px] w-full sm:h-[300px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={distribuzione}
          layout="vertical"
          margin={{ left: 8, right: 16, top: 4, bottom: 4 }}
        >
          <CartesianGrid horizontal={false} stroke="#f1f5f9" />
          <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
          <YAxis
            type="category"
            dataKey="stato"
            width={110}
            tick={{ fontSize: 10 }}
          />
          <Tooltip
            cursor={{ fill: "#f8fafc" }}
            formatter={(value) => [`${value} ticket`, "Totale"]}
          />
          <Bar dataKey="totale" radius={[0, 6, 6, 0]}>
            {distribuzione.map((entry, index) => (
              <Cell
                key={entry.stato}
                fill={CHART_COLORS[index % CHART_COLORS.length]}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function GraficoTempi({ data }: WidgetProps) {
  const tempi = useMemo(() => getTempiRisoluzione(data.tickets), [data]);

  if (tempi.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
        <Inbox size={28} className="text-[color-mix(in_srgb,var(--ui-fg-2)_60%,transparent)]" />
        <p className="text-[12px] font-medium text-[var(--ui-fg-2)]">
          Nessun ticket chiuso da analizzare
        </p>
      </div>
    );
  }

  const media =
    Math.round(
      (tempi.reduce((sum, item) => sum + item.giorniMedi, 0) / tempi.length) * 10
    ) / 10;

  return (
    <div>
      <div className="mb-3 flex items-baseline gap-2">
        <span className="text-3xl font-semibold tracking-tighter text-[var(--ui-fg)]">
          {media}
        </span>
        <span className="text-[12px] font-medium text-[var(--ui-fg-2)]">
          giorni medi di risoluzione
        </span>
      </div>

      <div className="h-[200px] w-full sm:h-[240px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={tempi} margin={{ left: 0, right: 16, top: 8, bottom: 4 }}>
            <CartesianGrid stroke="#f1f5f9" />
            <XAxis dataKey="mese" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
            <Tooltip
              formatter={(value, name) =>
                name === "giorniMedi"
                  ? [`${value} giorni`, "Media"]
                  : [`${value}`, "Ticket chiusi"]
              }
            />
            <Line
              type="monotone"
              dataKey="giorniMedi"
              stroke="#1A3DC2"
              strokeWidth={2.5}
              dot={{ r: 3 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Registro                                                            */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Contatore: solo il numero, in stile KPI                             */
/* ------------------------------------------------------------------ */

export function ContatoreTicket({
  data,
  config,
  numeroInTesta = false,
}: {
  data: HomeData;
  config: CustomCardConfig;
  /** Il numero è già nell'intestazione della card: qui solo proporzione e barra. */
  numeroInTesta?: boolean;
}) {
  const { trovati, base } = useMemo(() => {
    const trovati = filtraTicketCard(data.tickets, config, data.userId, { senzaLimite: true }).length;
    // Il confronto: i ticket aperti (o tutti) dell'ambito scelto in alto.
    const base = config.soloAperti
      ? data.tickets.filter((t) => !isTicketChiuso(t)).length
      : data.tickets.length;
    return { trovati, base };
  }, [data.tickets, data.userId, config]);

  const quota = base > 0 ? Math.round((trovati / base) * 100) : 0;
  const ambito = data.ambito === "tutti" ? "del team" : "tuoi";

  return (
    <div className="ui-cnt" data-in-testa={numeroInTesta || undefined} role="group" aria-label={`${trovati} ticket`}>
      {!numeroInTesta && <span className="num">{trovati}</span>}
      <span className="ui-cnt-meta">
        {trovati === 1 ? "ticket" : "ticket"} · {quota}% dei {base} {config.soloAperti ? "aperti" : "visibili"} {ambito}
      </span>
      <span className="ui-cnt-bar" aria-hidden>
        <span style={{ width: `${Math.min(100, quota)}%` }} />
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Card personalizzata                                                 */
/* ------------------------------------------------------------------ */

export function TicketCustom({
  data,
  config,
}: {
  data: HomeData;
  config: CustomCardConfig;
}) {
  const ticket = useMemo(
    () => filtraTicketCard(data.tickets, config, data.userId),
    [data.tickets, data.userId, config]
  );

  if (config.modo === "conteggio") {
    return <ContatoreTicket data={data} config={config} />;
  }

  if (ticket.length === 0) {
    return <WidgetEmpty testo="Nessun ticket con questi filtri" />;
  }

  const campi = config.campi.length > 0 ? config.campi : ["n_tag", "titolo"];

  if (config.modo === "tabella") {
    return (
      <div className="ui-table-wrap" data-no-top-scroll>
        <table className="ui-table">
          <thead>
            <tr>
              {campi.map((campo) => (
                <th key={campo} scope="col">
                  {etichettaCampoCard(campo)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ticket.map((t) => (
              <tr key={t.id}>
                {campi.map((campo, i) =>
                  i === 0 ? (
                    <td key={campo} className={campo === "n_tag" ? "tag nowrap" : undefined}>
                      <Link href={`/ticket/${t.id}`} className="ui-row-link">
                        {valoreCampoCard(t, campo)}
                      </Link>
                    </td>
                  ) : (
                    <td key={campo} className={campo === "n_tag" ? "tag nowrap" : undefined}>
                      {valoreCampoCard(t, campo)}
                    </td>
                  )
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Modalità lista: la stessa riga delle altre card. Stato e priorità vanno
  // a destra, la nota importante sotto, gli altri campi sulla riga di
  // informazioni, nell'ordine scelto nell'editor.
  const speciali = new Set(["n_tag", "titolo", "stato", "priorita", "note_importanti"]);
  const altri = campi.filter((c) => !speciali.has(c));

  return (
    <div className="flex flex-col gap-2">
      {ticket.map((t) => (
        <RigaTicket
          key={t.id}
          ticket={t}
          mostraTag={campi.includes("n_tag")}
          mostraTitolo={campi.includes("titolo")}
          stato={campi.includes("stato")}
          priorita={campi.includes("priorita")}
          nota={campi.includes("note_importanti") ? t.note_importanti : null}
          meta={altri.map((campo) => {
            const valore = valoreCampoCard(t, campo);
            if (valore === "—") return "";
            return config.mostraEtichette ? `${etichettaCampoCard(campo)} ${valore}` : valore;
          })}
        />
      ))}
    </div>
  );
}

export const WIDGET_COMPONENTS: Record<
  HomeWidgetId,
  (props: WidgetProps) => React.ReactElement
> = {
  kpi_riepilogo: ({ data }) => (
    <KpiRiepilogo tickets={data.tickets} userId={data.userId} ambito={data.ambito} />
  ),
  priorita_oggi: ({ data }) => <PrioritaOggi tickets={data.tickets} userId={data.userId} />,
  todo_oggi: ({ data }) => <TodoOggi userId={data.userId} />,
  prossimi_rilasci: ({ data }) => <ProssimiRilasci tickets={data.tickets} userId={data.userId} />,
  code_lavoro: ({ data }) => <CodeLavoro tickets={data.tickets} userId={data.userId} />,
  attivita_assegnate: AttivitaAssegnate,
  ticket_urgenti: TicketUrgenti,
  sla_in_scadenza: SlaInScadenza,
  attivita_ferme: AttivitaFerme,
  bloccati_business: BloccatiBusiness,
  ultimo_ping: UltimoPing,
  note_importanti: NoteWidget,
  notifiche_importanti: NotificheImportanti,
  prossime_scadenze: ProssimeScadenze,
  carico_team: CaricoTeam,
  grafico_stati: GraficoStati,
  grafico_tempi: GraficoTempi,
  // Gestite a parte in HomeDashboard: ricevono anche la configurazione.
  ticket_custom: () => <></>,
  nota_singola: () => <></>,
  // Widget di monitoraggio: caricano da soli i propri dati.
  monitor_job: () => <JobMonitorWidget compatto />,
  stato_sistema: () => <StatoSistemaWidget />,
  link_rapidi: () => <LinkRapidiWidget />,
  // Gestita a parte in HomeDashboard: riceve il nome del blocco.
  blocco_esterno: () => <></>,
  // Blocco di card: lo disegna HomeDashboard (titolo chiudibile).
  sezione: () => <></>,
  // Gestito in HomeDashboard: riceve la configurazione dei filtri.
  contatore: () => <></>,
};

/** Contatore mostrato nell'intestazione della card. */
export function getWidgetCount(
  id: HomeWidgetId,
  data: HomeData
): number | null {
  const now = new Date();

  switch (id) {
    case "attivita_assegnate":
      return data.tickets.filter(
        (ticket) =>
          isTicketAperto(ticket) &&
          data.userId &&
          String(ticket.assignee ?? "") === data.userId
      ).length;

    case "ticket_urgenti":
      return data.tickets.filter(isTicketUrgente).length;

    case "sla_in_scadenza":
      return data.tickets.filter((ticket) => {
        const sla = getSlaInfo(ticket, now);
        return sla.scaduto || sla.inScadenza;
      }).length;

    case "attivita_ferme":
      return data.tickets.filter((ticket) => isTicketFermo(ticket, now)).length;

    case "bloccati_business":
      return data.tickets.filter(isBloccatoDaBusiness).length;

    case "ultimo_ping":
      return data.tickets.filter((ticket) => isPingScaduto(ticket, now)).length;

    case "notifiche_importanti":
      return data.tickets.filter(
        (ticket) => getMotiviNotifica(ticket).length > 0
      ).length;

    case "prossime_scadenze":
      return getProssimeScadenze(data.tickets, 14, now).length;

    default:
      return null;
  }
}
