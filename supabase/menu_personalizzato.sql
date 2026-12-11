-- Menu personalizzato per utente.
-- Una riga per utente con le categorie del menu (nome, icona, pagine in
-- ordine) e le pagine nascoste. La scrive Impostazioni › Voci del menu
-- tramite /api/settings/menu, con la sessione dell'utente.
--
-- Da eseguire una volta nel SQL Editor di Supabase (progetto MyHRM).

create table if not exists public.user_menu_config (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- { "gruppi": [ { "id", "nome", "icona", "voci": ["/path", ...] } ],
  --   "nascoste": ["/path", ...] }
  config jsonb not null default '{"gruppi": [], "nascoste": []}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_menu_config_config_oggetto check (jsonb_typeof(config) = 'object')
);

comment on table public.user_menu_config is
  'Menu personalizzato: categorie, icone e ordine delle pagine per ogni utente.';

-- updated_at automatico
create or replace function public.user_menu_config_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists user_menu_config_updated_at on public.user_menu_config;
create trigger user_menu_config_updated_at
  before update on public.user_menu_config
  for each row execute function public.user_menu_config_set_updated_at();

-- RLS: ogni utente vede e modifica solo il proprio menu.
alter table public.user_menu_config enable row level security;

drop policy if exists "user_menu_config_select" on public.user_menu_config;
create policy "user_menu_config_select"
  on public.user_menu_config
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "user_menu_config_insert" on public.user_menu_config;
create policy "user_menu_config_insert"
  on public.user_menu_config
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "user_menu_config_update" on public.user_menu_config;
create policy "user_menu_config_update"
  on public.user_menu_config
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "user_menu_config_delete" on public.user_menu_config;
create policy "user_menu_config_delete"
  on public.user_menu_config
  for delete to authenticated
  using (auth.uid() = user_id);
