-- Aggiornamento della Knowledge dalle fonti (Drive, email, GitHub, OneDrive).
-- Da eseguire una volta nel SQL Editor di Supabase, DOPO knowledge.sql.
--
-- Il job notturno (/api/knowledge/sync) confronta le fonti con l'ultima
-- versione vista e, se qualcosa è cambiato, prepara una PROPOSTA. La scheda
-- cambia solo quando qualcuno la accetta dalla pagina Knowledge.
-- Lo script non scrive dati.

-- Proposte di modifica o di nuove schede, da approvare
create table if not exists public.knowledge_proposte (
  id uuid primary key default gen_random_uuid(),
  -- null = proposta di una scheda nuova
  scheda_id text null references public.knowledge (id) on delete cascade,
  fonte_tipo text not null check (fonte_tipo in ('drive', 'email', 'github', 'onedrive')),
  -- Riferimento univoco della fonte (id del file, del thread, del repository…)
  fonte_rif text not null,
  fonte_titolo text null,
  fonte_url text null,
  fonte_modificata_il timestamptz null,
  -- Campi proposti per la scheda (solo quelli da cambiare)
  proposta jsonb not null,
  -- Spiegazione breve di cosa è cambiato nella fonte
  motivo text not null default '',
  stato text not null default 'in_attesa' check (stato in ('in_attesa', 'accettata', 'scartata')),
  deciso_da uuid null references auth.users (id) on delete set null,
  deciso_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists knowledge_proposte_attesa_idx
  on public.knowledge_proposte (stato, created_at desc);
create unique index if not exists knowledge_proposte_unica_attesa
  on public.knowledge_proposte (fonte_tipo, fonte_rif, coalesce(scheda_id, ''))
  where stato = 'in_attesa';

-- Ultima versione vista di ogni fonte (data di modifica, commit, ultimo messaggio)
create table if not exists public.knowledge_fonti_stato (
  chiave text primary key,
  ultima_versione text null,
  dettaglio text null,
  controllato_at timestamptz not null default now()
);

alter table public.knowledge_proposte enable row level security;
alter table public.knowledge_fonti_stato enable row level security;

-- Lettura: gli stessi account che leggono la Knowledge (is_account_hrm, in knowledge.sql).
drop policy if exists knowledge_proposte_select on public.knowledge_proposte;
create policy knowledge_proposte_select on public.knowledge_proposte
  for select to authenticated using ((select public.is_account_hrm()));

drop policy if exists knowledge_fonti_stato_select on public.knowledge_fonti_stato;
create policy knowledge_fonti_stato_select on public.knowledge_fonti_stato
  for select to authenticated using ((select public.is_account_hrm()));

-- Nessuna policy di scrittura: scrive solo il job (chiave di servizio) e,
-- per accettare o scartare, le due funzioni qui sotto.

create or replace function public.knowledge_accetta_proposta(p_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.knowledge_proposte;
  v jsonb;
  nuovo_id text;
begin
  if not public.is_account_hrm() then
    raise exception 'Non autorizzato';
  end if;

  select * into r from public.knowledge_proposte where id = p_id for update;
  if not found then
    raise exception 'Proposta non trovata';
  end if;
  if r.stato <> 'in_attesa' then
    raise exception 'La proposta è già stata gestita';
  end if;

  v := r.proposta;

  if r.scheda_id is null then
    if coalesce(trim(v->>'titolo'), '') = '' then
      raise exception 'La proposta non ha un titolo';
    end if;

    nuovo_id := coalesce(
      nullif(v->>'id', ''),
      'k-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)
    );

    insert into public.knowledge (
      id, tipo, titolo, sintesi, contenuto, parole_chiave, cliente, strumenti,
      stato, referente, fonte, url, aggiornato_il
    ) values (
      nuovo_id,
      coalesce(nullif(v->>'tipo', ''), 'Guida'),
      v->>'titolo',
      coalesce(v->>'sintesi', ''),
      coalesce(v->>'contenuto', ''),
      coalesce(v->>'parole_chiave', ''),
      coalesce(nullif(v->>'cliente', ''), (select k.cliente from public.knowledge k limit 1), 'Da definire'),
      coalesce(array(select jsonb_array_elements_text(coalesce(v->'strumenti', '[]'::jsonb))), '{}'),
      coalesce(nullif(v->>'stato', ''), 'Da verificare'),
      nullif(v->>'referente', ''),
      coalesce(nullif(v->>'fonte', ''), r.fonte_titolo),
      coalesce(nullif(v->>'url', ''), r.fonte_url),
      coalesce((v->>'aggiornato_il')::date, (r.fonte_modificata_il at time zone 'Europe/Rome')::date, current_date)
    );
  else
    update public.knowledge k set
      tipo          = case when v ? 'tipo' then v->>'tipo' else k.tipo end,
      titolo        = case when v ? 'titolo' then v->>'titolo' else k.titolo end,
      sintesi       = case when v ? 'sintesi' then v->>'sintesi' else k.sintesi end,
      contenuto     = case when v ? 'contenuto' then v->>'contenuto' else k.contenuto end,
      parole_chiave = case when v ? 'parole_chiave' then v->>'parole_chiave' else k.parole_chiave end,
      stato         = case when v ? 'stato' then v->>'stato' else k.stato end,
      referente     = case when v ? 'referente' then v->>'referente' else k.referente end,
      fonte         = case when v ? 'fonte' then v->>'fonte' else k.fonte end,
      strumenti     = case when v ? 'strumenti'
                        then array(select jsonb_array_elements_text(v->'strumenti'))
                        else k.strumenti end,
      aggiornato_il = case when v ? 'aggiornato_il' then (v->>'aggiornato_il')::date else k.aggiornato_il end,
      updated_at    = now()
    where k.id = r.scheda_id;

    if not found then
      raise exception 'Scheda non trovata';
    end if;
    nuovo_id := r.scheda_id;
  end if;

  update public.knowledge_proposte
     set stato = 'accettata', deciso_da = auth.uid(), deciso_at = now(), updated_at = now()
   where id = p_id;

  return nuovo_id;
end;
$$;

create or replace function public.knowledge_scarta_proposta(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_account_hrm() then
    raise exception 'Non autorizzato';
  end if;

  update public.knowledge_proposte
     set stato = 'scartata', deciso_da = auth.uid(), deciso_at = now(), updated_at = now()
   where id = p_id and stato = 'in_attesa';

  if not found then
    raise exception 'Proposta non trovata o già gestita';
  end if;
end;
$$;

revoke all on function public.knowledge_accetta_proposta(uuid) from public, anon;
revoke all on function public.knowledge_scarta_proposta(uuid) from public, anon;
grant execute on function public.knowledge_accetta_proposta(uuid) to authenticated;
grant execute on function public.knowledge_scarta_proposta(uuid) to authenticated;

-- Realtime: le proposte compaiono nella pagina appena il job le crea.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'knowledge_proposte'
  ) then
    alter publication supabase_realtime add table public.knowledge_proposte;
  end if;
end;
$$;
