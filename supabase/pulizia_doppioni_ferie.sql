-- Permessi e ferie: elimina le richieste doppie e impedisce che si ricreino.
-- Doppia = stessa persona, tipo, date e orari. Di ogni gruppo resta una sola
-- richiesta: quella approvata se c'è, altrimenti la più vecchia.
--
-- Da eseguire nel SQL Editor di Supabase. Prima guarda l'anteprima (passo 1):
-- il passo 2 cancella le copie e non si può annullare.

-- 1. ANTEPRIMA: le copie che verranno eliminate
with gruppi as (
  select id, profilo_id, tipo, data_inizio, data_fine, ora_inizio, ora_fine, stato, note,
         row_number() over (
           partition by profilo_id, tipo, data_inizio, data_fine,
                        coalesce(ora_inizio, time '00:00'), coalesce(ora_fine, time '00:00')
           order by (stato = 'approvata') desc, created_at, id
         ) as n
  from public.richieste_assenza
)
select g.*, p.nome_completo
from gruppi g
left join public.profili p on p.id = g.profilo_id
where g.n > 1
order by g.data_inizio desc;

-- 2. PULIZIA: elimina le copie e aggiunge il vincolo che impedisce nuovi doppioni
begin;

with gruppi as (
  select id,
         row_number() over (
           partition by profilo_id, tipo, data_inizio, data_fine,
                        coalesce(ora_inizio, time '00:00'), coalesce(ora_fine, time '00:00')
           order by (stato = 'approvata') desc, created_at, id
         ) as n
  from public.richieste_assenza
)
delete from public.richieste_assenza r
using gruppi g
where r.id = g.id and g.n > 1;

create unique index if not exists richieste_assenza_unica
  on public.richieste_assenza (
    profilo_id, tipo, data_inizio, data_fine,
    coalesce(ora_inizio, time '00:00'), coalesce(ora_fine, time '00:00')
  );

commit;
