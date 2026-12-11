-- Permessi e ferie: approvazione aperta a tutti.
-- Da eseguire nel SQL Editor di Supabase se hai già eseguito
-- supabase/permessi_ferie.sql (la versione aggiornata lo contiene già).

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

-- Tutti possono approvare o rifiutare (aggiornare lo stato); quali campi si
-- possono cambiare lo decide il trigger qui sopra.
drop policy if exists "richieste_assenza_update" on public.richieste_assenza;
create policy "richieste_assenza_update"
  on public.richieste_assenza
  for update to authenticated
  using (true)
  with check (true);
