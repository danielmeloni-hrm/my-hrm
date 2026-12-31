-- Blocchi HTML generati da un'altra AI e mostrati come widget in MyHRM
-- (pagina /widget e Home). Da eseguire una volta nel SQL Editor di Supabase.
-- Non scrive dati.
--
-- Ogni riga è un blocco completo (un piccolo file HTML), caricato con
-- PUT /api/blocchi/<nome> e la chiave BLOCCHI_UPLOAD_KEY. La tabella si
-- legge e si scrive solo dal server (service role): per questo non ci sono
-- policy RLS, ed è voluto.

create table if not exists public.widget_blocchi (
  nome text primary key check (nome ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  titolo text not null check (char_length(titolo) between 1 and 80),
  descrizione text null check (char_length(descrizione) <= 300),
  html text not null,
  byte integer not null default 0,
  aggiornato_il timestamptz not null default now(),
  created_at timestamptz not null default now()
);

comment on table public.widget_blocchi is
  'Blocchi HTML generati da un''AI esterna (es. esito dei job); letti solo dal server.';

alter table public.widget_blocchi enable row level security;
revoke all on public.widget_blocchi from anon, authenticated;
grant select, insert, update, delete on public.widget_blocchi to service_role;
