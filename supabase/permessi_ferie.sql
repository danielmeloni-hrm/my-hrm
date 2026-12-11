-- Permessi e ferie.
-- Sostituisce il foglio "Prospetto Ferie": una riga per richiesta.
--   tipo F  = Ferie (giorni)
--   tipo PM = Permesso mattutino (ore)
--   tipo PP = Permesso pomeridiano (ore)
--   tipo P  = Permesso giornaliero (giorni)
--   tipo M  = Malattia (giorni)
-- Il simbolo mostrato (F, PM2, PP4, P, M) si ricava da tipo e ore.
--
-- Da eseguire una volta nel SQL Editor di Supabase (progetto MyHRM).

create table if not exists public.richieste_assenza (
  id uuid primary key default gen_random_uuid(),
  profilo_id uuid not null references public.profili (id) on delete cascade,
  tipo text not null check (tipo in ('F', 'PM', 'PP', 'P', 'M')),
  data_inizio date not null,
  data_fine date not null,
  ora_inizio time,
  ora_fine time,
  -- Ore del permesso (PM/PP). Null per i tipi a giorni.
  ore numeric(4, 1) check (ore is null or (ore > 0 and ore <= 12)),
  note text check (note is null or char_length(note) <= 500),
  stato text not null default 'in_attesa'
    check (stato in ('in_attesa', 'approvata', 'rifiutata')),
  approvata_da uuid references public.profili (id) on delete set null,
  approvata_il timestamptz,
  -- Eventi Google Calendar creati dal vecchio script (per non duplicarli).
  google_event_ids text[],
  creato_da uuid default auth.uid() references public.profili (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint richieste_assenza_date check (data_fine >= data_inizio),
  constraint richieste_assenza_orari check (
    ora_inizio is null or ora_fine is null or ora_fine > ora_inizio
  )
);

create index if not exists richieste_assenza_periodo_idx
  on public.richieste_assenza (data_inizio, data_fine);
create index if not exists richieste_assenza_profilo_idx
  on public.richieste_assenza (profilo_id);

-- Niente richieste doppie: stessa persona, tipo, date e orari.
create unique index if not exists richieste_assenza_unica
  on public.richieste_assenza (
    profilo_id, tipo, data_inizio, data_fine,
    coalesce(ora_inizio, time '00:00'), coalesce(ora_fine, time '00:00')
  );

comment on table public.richieste_assenza is
  'Richieste di ferie, permessi e malattia. Chiunque può approvarle o rifiutarle.';

-- Ruolo dell'utente collegato
create or replace function public.is_hr_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profili p
    where p.id = auth.uid() and upper(coalesce(p.ruolo, '')) = 'HR_ADMIN'
  );
$$;

-- updated_at e regole di modifica.
-- Chiunque può approvare, rifiutare o rimettere in attesa una richiesta:
-- chi lo ha fatto e quando lo scrive il database, non il client.
-- Gli altri campi (persona, tipo, date, orari, note) li cambia solo chi ha
-- fatto la richiesta finché è in attesa, oppure un HR_ADMIN.
create or replace function public.richieste_assenza_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();

  if tg_op = 'UPDATE'
     and not public.is_hr_admin()
     and (new.profilo_id, new.tipo, new.data_inizio, new.data_fine,
          new.ora_inizio, new.ora_fine, new.ore, new.note)
         is distinct from
         (old.profilo_id, old.tipo, old.data_inizio, old.data_fine,
          old.ora_inizio, old.ora_fine, old.ore, old.note)
     and (old.profilo_id <> auth.uid() or old.stato <> 'in_attesa')
  then
    raise exception 'Puoi modificare solo le tue richieste ancora in attesa.';
  end if;

  if new.stato = 'in_attesa' then
    new.approvata_da := null;
    new.approvata_il := null;
  elsif tg_op = 'INSERT' or new.stato is distinct from old.stato then
    new.approvata_da := auth.uid();
    new.approvata_il := now();
  end if;

  return new;
end;
$$;

drop trigger if exists richieste_assenza_before_write on public.richieste_assenza;
create trigger richieste_assenza_before_write
  before insert or update on public.richieste_assenza
  for each row execute function public.richieste_assenza_before_write();

-- RLS
alter table public.richieste_assenza enable row level security;

-- Tutti i colleghi vedono il calendario delle assenze, come nel foglio condiviso.
drop policy if exists "richieste_assenza_select" on public.richieste_assenza;
create policy "richieste_assenza_select"
  on public.richieste_assenza
  for select to authenticated
  using (true);

-- Ognuno inserisce le proprie richieste; l'HR_ADMIN anche per gli altri.
drop policy if exists "richieste_assenza_insert" on public.richieste_assenza;
create policy "richieste_assenza_insert"
  on public.richieste_assenza
  for insert to authenticated
  with check (profilo_id = auth.uid() or public.is_hr_admin());

-- Tutti possono approvare o rifiutare (aggiornare lo stato); quali campi si
-- possono cambiare lo decide il trigger qui sopra.
drop policy if exists "richieste_assenza_update" on public.richieste_assenza;
create policy "richieste_assenza_update"
  on public.richieste_assenza
  for update to authenticated
  using (true)
  with check (true);

drop policy if exists "richieste_assenza_delete" on public.richieste_assenza;
create policy "richieste_assenza_delete"
  on public.richieste_assenza
  for delete to authenticated
  using ((profilo_id = auth.uid() and stato = 'in_attesa') or public.is_hr_admin());

-- Realtime: la pagina Permessi e ferie si aggiorna da sola quando una
-- richiesta viene creata, approvata, rifiutata o eliminata.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'richieste_assenza'
  ) then
    alter publication supabase_realtime add table public.richieste_assenza;
  end if;
end;
$$;
