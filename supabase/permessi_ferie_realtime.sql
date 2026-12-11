-- Da eseguire nel SQL Editor di Supabase se hai già eseguito permessi_ferie.sql.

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
