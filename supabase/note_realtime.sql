-- Da eseguire una volta nel SQL Editor di Supabase.
--
-- Realtime per la pagina Note: le modifiche a note, cartelle, posizioni
-- personali e pin arrivano subito alle altre schede, agli altri dispositivi
-- e alle persone con cui una nota è condivisa.
-- Supabase applica le policy RLS di lettura: ognuno riceve solo le righe
-- che può già vedere. Lo script non modifica dati né policy.

do $$
declare
  t text;
begin
  foreach t in array array[
    'editor_notes',
    'editor_note_groups',
    'editor_note_user_settings',
    'editor_note_pins'
  ]
  loop
    if not exists (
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

-- Controllo: devono comparire le quattro tabelle.
select tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
  and tablename like 'editor_note%';
