-- Dashboard personali dei widget (pagina /dashboard_widget) e tag dei
-- blocchi dall'AI. Da eseguire una volta nel SQL Editor di Supabase, dopo
-- blocchi_widget.sql. Non scrive dati.

-- Tag dei blocchi: arrivano con l'intestazione X-Tag del caricamento.
alter table public.widget_blocchi
  add column if not exists tag text[] not null default '{}';

-- Una riga per utente: schede, aree e widget della sua dashboard.
-- { "schede": [ { "id", "nome", "aree": [ { "id", "titolo",
--     "widget": [ { "key", "widget", "larghezza", "altezza" } ] } ] } ] }
create table if not exists public.user_widget_dashboard (
  user_id uuid primary key references auth.users (id) on delete cascade,
  config jsonb not null default '{"schede": []}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint user_widget_dashboard_oggetto check (jsonb_typeof(config) = 'object'),
  constraint user_widget_dashboard_dimensione check (pg_column_size(config) < 200000)
);

comment on table public.user_widget_dashboard is
  'Dashboard personale dei widget: schede, aree e posizione dei widget per utente.';

create or replace function public.user_widget_dashboard_set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists user_widget_dashboard_updated_at on public.user_widget_dashboard;
create trigger user_widget_dashboard_updated_at before update on public.user_widget_dashboard
  for each row execute function public.user_widget_dashboard_set_updated_at();

-- RLS: ognuno vede e modifica solo la propria dashboard.
alter table public.user_widget_dashboard enable row level security;

drop policy if exists uwd_select on public.user_widget_dashboard;
create policy uwd_select on public.user_widget_dashboard for select to authenticated using (user_id = auth.uid());
drop policy if exists uwd_insert on public.user_widget_dashboard;
create policy uwd_insert on public.user_widget_dashboard for insert to authenticated with check (user_id = auth.uid());
drop policy if exists uwd_update on public.user_widget_dashboard;
create policy uwd_update on public.user_widget_dashboard for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists uwd_delete on public.user_widget_dashboard;
create policy uwd_delete on public.user_widget_dashboard for delete to authenticated using (user_id = auth.uid());
