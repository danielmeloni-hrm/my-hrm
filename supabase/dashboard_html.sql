-- Dashboard HTML di Simona (ESS e Sika), mostrate in /overview_progetti.
-- Da eseguire una volta nel SQL Editor di Supabase. Non scrive dati.
--
-- Ogni riga è una dashboard completa (un file HTML), caricata ogni giorno
-- dal PC di Simona con PUT /api/dashboard/<nome> e la chiave
-- DASHBOARD_UPLOAD_KEY. La tabella si legge e si scrive solo dal server
-- (service role): per questo non ci sono policy RLS, ed è voluto.
--
-- Per aggiungere un cliente: modificare il vincolo su "nome" e la lista
-- DASHBOARD_NOMI in src/lib/dashboard-html.ts.

create table if not exists public.dashboard_html (
  nome text primary key check (nome in ('ess', 'sika')),
  html text not null,
  aggiornato_il timestamptz not null default now()
);

comment on table public.dashboard_html is
  'Dashboard HTML (ESS, Sika) caricate dal PC di Simona; lette solo dal server.';

alter table public.dashboard_html enable row level security;
revoke all on public.dashboard_html from anon, authenticated;
grant select, insert, update on public.dashboard_html to service_role;
