-- Da eseguire una volta nel SQL Editor di Supabase.
--
-- 1) Controllo: quali tabelle ricevono già gli aggiornamenti in tempo reale?
--    Se "ticket" o "incident" non compaiono, le pagine Attività in lavorazione,
--    Sprint, Opex, Home, I miei ticket e Tutti i ticket non si aggiornano da sole.
select tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
order by tablename;

-- 2) Aggiunge ticket e incident al canale realtime (solo se mancano).
--    Supabase applica le policy RLS di lettura: ognuno riceve solo le righe
--    che può già vedere. Lo script non modifica dati né policy.
do $$
declare
  t text;
begin
  foreach t in array array['ticket', 'incident']
  loop
    if exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = t
    ) and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- 3) Ricontrollo: ora devono comparire ticket e incident.
select tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
  and tablename in ('ticket', 'incident');
