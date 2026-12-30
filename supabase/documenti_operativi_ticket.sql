-- Ticket collegati ai documenti operativi (pagina Documenti e progetti).
-- Da eseguire una volta nel SQL Editor di Supabase. Non scrive dati.
--
-- Un documento può avere più ticket e un ticket più documenti. Ogni
-- collegamento punta a un'attività (tabella ticket) oppure a un incident.
-- I tipi delle chiavi sono letti dalle tabelle esistenti, così le chiavi
-- esterne combaciano qualunque sia il tipo degli id.

do $$
declare
  tipo_doc text;
  tipo_ticket text;
  tipo_incident text;
begin
  select format_type(a.atttypid, a.atttypmod) into tipo_doc
    from pg_attribute a
   where a.attrelid = 'public.documenti_operativi'::regclass and a.attname = 'id' and not a.attisdropped;
  select format_type(a.atttypid, a.atttypmod) into tipo_ticket
    from pg_attribute a
   where a.attrelid = 'public.ticket'::regclass and a.attname = 'id' and not a.attisdropped;
  select format_type(a.atttypid, a.atttypmod) into tipo_incident
    from pg_attribute a
   where a.attrelid = to_regclass('public.incident') and a.attname = 'id' and not a.attisdropped;

  if to_regclass('public.documenti_operativi_ticket') is null then
    execute format($f$
      create table public.documenti_operativi_ticket (
        id uuid primary key default gen_random_uuid(),
        documento_id %1$s not null references public.documenti_operativi (id) on delete cascade,
        ticket_id %2$s null references public.ticket (id) on delete cascade,
        %3$s
        creato_da uuid null references auth.users (id) on delete set null default auth.uid(),
        created_at timestamptz not null default now()
      )$f$,
      tipo_doc,
      tipo_ticket,
      case
        when tipo_incident is null then 'incident_id uuid null,'
        else format('incident_id %s null references public.incident (id) on delete cascade,', tipo_incident)
      end
    );

    alter table public.documenti_operativi_ticket
      add constraint documenti_operativi_ticket_uno_solo
      check ((ticket_id is not null)::int + (incident_id is not null)::int = 1);
  end if;
end;
$$;

comment on table public.documenti_operativi_ticket is
  'Collegamenti tra documenti operativi e ticket (attività o incident).';

create unique index if not exists documenti_operativi_ticket_unico_ticket
  on public.documenti_operativi_ticket (documento_id, ticket_id) where ticket_id is not null;
create unique index if not exists documenti_operativi_ticket_unico_incident
  on public.documenti_operativi_ticket (documento_id, incident_id) where incident_id is not null;
create index if not exists documenti_operativi_ticket_ticket_idx
  on public.documenti_operativi_ticket (ticket_id);
create index if not exists documenti_operativi_ticket_incident_idx
  on public.documenti_operativi_ticket (incident_id);

-- Permessi: come per documenti e ticket, tutto il team collegato.
alter table public.documenti_operativi_ticket enable row level security;

drop policy if exists dot_select on public.documenti_operativi_ticket;
create policy dot_select on public.documenti_operativi_ticket
  for select to authenticated using (true);

drop policy if exists dot_insert on public.documenti_operativi_ticket;
create policy dot_insert on public.documenti_operativi_ticket
  for insert to authenticated with check (true);

drop policy if exists dot_delete on public.documenti_operativi_ticket;
create policy dot_delete on public.documenti_operativi_ticket
  for delete to authenticated using (true);

-- Realtime: i collegamenti si aggiornano da soli nella pagina.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public'
      and tablename = 'documenti_operativi_ticket'
  ) then
    alter publication supabase_realtime add table public.documenti_operativi_ticket;
  end if;
end;
$$;
