-- Knowledge per cliente (pagina /knowledge).
-- Da eseguire una volta nel SQL Editor di Supabase, PRIMA di knowledge_dati.sql.
--
-- I contenuti sono riservati: knowledge_dati.sql NON va salvato nel repository
-- (è escluso da .gitignore). Le schede si modificano dal Table Editor di Supabase.
-- Lo script non scrive dati.

create table if not exists public.knowledge (
  id text primary key,
  tipo text not null,
  titolo text not null,
  sintesi text not null default '',
  -- Testo in Markdown
  contenuto text not null default '',
  -- Sinonimi e codici usati solo dalla ricerca
  parole_chiave text not null default '',
  -- Cliente a cui appartiene la scheda (selettore in cima alla pagina)
  cliente text not null,
  strumenti text[] not null default '{}',
  stato text not null,
  referente text,
  fonte text,
  url text,
  -- Data dell'ultimo aggiornamento della fonte (vuota se non rilevata)
  aggiornato_il date,
  -- Schema del flusso, in SVG (mostrato come immagine: niente script)
  schema_svg text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists knowledge_cliente_idx on public.knowledge (cliente);

alter table public.knowledge enable row level security;

-- Solo account HRM con email confermata: la registrazione al gestionale è
-- aperta, quindi "authenticated" da solo non basta per contenuti riservati.
-- Se il team usa altri domini, aggiungerli nell'elenco qui sotto.
create or replace function public.is_account_hrm() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
      and lower(split_part(u.email, '@', 2)) in ('hrm.group')
  );
$$;

revoke all on function public.is_account_hrm() from public, anon;
grant execute on function public.is_account_hrm() to authenticated;

drop policy if exists "knowledge_select" on public.knowledge;
create policy "knowledge_select" on public.knowledge
  for select to authenticated using ((select public.is_account_hrm()));

-- Nessuna policy di scrittura: dall'app le schede si leggono soltanto.

-- Realtime: la pagina si aggiorna quando una scheda cambia dal Table Editor.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'knowledge'
  ) then
    alter publication supabase_realtime add table public.knowledge;
  end if;
end;
$$;
