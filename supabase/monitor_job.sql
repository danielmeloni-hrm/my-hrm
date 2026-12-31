-- Monitoraggio dei job di manutenzione (pagina /widget e widget della Home).
-- Da eseguire una volta nel SQL Editor di Supabase. Non scrive dati.
--
-- job_monitor: i job registrati dal team (nome, frequenza attesa, chi li
--              segue) con una chiave segreta per job.
-- job_run:     le esecuzioni. Le scrive solo il server (/api/jobs/ping) con
--              la service role, dopo aver controllato la chiave del job.
--
-- Niente realtime: le pagine rileggono ogni 5 minuti, per non pesare sul
-- database.

-- Chi fa parte del team: ha un profilo MyHRM.
create or replace function public.is_profilo_myhrm() returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profili p where p.id = auth.uid());
$$;
revoke all on function public.is_profilo_myhrm() from public, anon;
grant execute on function public.is_profilo_myhrm() to authenticated;

create table if not exists public.job_monitor (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  nome text not null check (char_length(nome) between 1 and 80),
  descrizione text null check (char_length(descrizione) <= 1000),
  -- dove gira: pc, n8n, power_automate, github, vercel, supabase, altro
  sorgente text not null default 'altro',
  -- ogni quanti minuti deve arrivare un'esecuzione; null = nessun controllo
  frequenza_minuti integer null check (frequenza_minuti is null or frequenza_minuti between 5 and 525600),
  -- margine prima di segnalare il job come "non eseguito"
  tolleranza_minuti integer not null default 30 check (tolleranza_minuti between 0 and 10080),
  attivo boolean not null default true,
  seguito_da uuid[] not null default '{}',
  -- chiave del job: va nell'header Authorization dello script
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  creato_da uuid null default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.job_run (
  id bigint generated always as identity primary key,
  job_id uuid not null references public.job_monitor (id) on delete cascade,
  stato text not null check (stato in ('ok', 'errore', 'avviso', 'in_corso')),
  -- id facoltativo dell'esecuzione: unisce "in_corso" e l'esito finale
  esecuzione text null check (char_length(esecuzione) <= 100),
  iniziato_il timestamptz null,
  finito_il timestamptz null,
  durata_ms integer null check (durata_ms is null or durata_ms >= 0),
  messaggio text null check (char_length(messaggio) <= 2000),
  dettagli jsonb null,
  ricevuto_il timestamptz not null default now()
);

create index if not exists job_run_job_ricevuto_idx on public.job_run (job_id, ricevuto_il desc);
create index if not exists job_run_esecuzione_idx on public.job_run (job_id, esecuzione) where esecuzione is not null;

-- updated_at automatico
create or replace function public.job_monitor_set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists job_monitor_updated_at on public.job_monitor;
create trigger job_monitor_updated_at before update on public.job_monitor
  for each row execute function public.job_monitor_set_updated_at();

-- RLS: il team gestisce i job; le esecuzioni si leggono e basta.
alter table public.job_monitor enable row level security;
alter table public.job_run enable row level security;

drop policy if exists job_monitor_select on public.job_monitor;
create policy job_monitor_select on public.job_monitor for select to authenticated using (public.is_profilo_myhrm());
drop policy if exists job_monitor_insert on public.job_monitor;
create policy job_monitor_insert on public.job_monitor for insert to authenticated with check (public.is_profilo_myhrm());
drop policy if exists job_monitor_update on public.job_monitor;
create policy job_monitor_update on public.job_monitor for update to authenticated
  using (public.is_profilo_myhrm()) with check (public.is_profilo_myhrm());
drop policy if exists job_monitor_delete on public.job_monitor;
create policy job_monitor_delete on public.job_monitor for delete to authenticated using (public.is_profilo_myhrm());

drop policy if exists job_run_select on public.job_run;
create policy job_run_select on public.job_run for select to authenticated using (public.is_profilo_myhrm());

-- Segui / smetti di seguire un job, senza sovrascrivere chi lo segue già.
create or replace function public.job_monitor_segui(p_job uuid, p_segui boolean) returns uuid[]
language plpgsql
security invoker
set search_path = public
as $$
declare
  risultato uuid[];
begin
  if auth.uid() is null then
    raise exception 'Utente non autenticato';
  end if;
  update public.job_monitor
     set seguito_da = case
       when p_segui then array(select distinct unnest(array_append(seguito_da, auth.uid())))
       else array_remove(seguito_da, auth.uid())
     end
   where id = p_job
  returning seguito_da into risultato;
  return risultato;
end;
$$;
revoke all on function public.job_monitor_segui(uuid, boolean) from public, anon;
grant execute on function public.job_monitor_segui(uuid, boolean) to authenticated;
