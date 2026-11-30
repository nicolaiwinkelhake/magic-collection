-- ============================================================
-- Migration 049 – Fragen an einzelne Nutzer (in der App)
-- Für Fälle, in denen eine Änderung an fremden Daten erst bestätigt werden
-- soll: Die Frage erscheint beim nächsten Öffnen der App mit Ja/Nein; die
-- Antwort wird gespeichert und – je nach Art (kind) – sofort umgesetzt.
-- Arten:
--   wishlist_folders_backfill: Sammlungskarten in die Ordner der passenden
--   Wunschlisten-Einträge legen (wie Trigger aus Migration 048, nachträglich)
-- ============================================================
create table if not exists public.user_prompts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  asked_by uuid references auth.users(id) on delete set null,
  kind text not null,
  title text not null,
  body text not null,
  yes_label text not null default 'Ja',
  no_label text not null default 'Nein',
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  answer boolean
);
create index if not exists user_prompts_open_idx on public.user_prompts (user_id) where answered_at is null;
alter table public.user_prompts enable row level security;
drop policy if exists "Eigene Fragen sehen" on public.user_prompts;
create policy "Eigene Fragen sehen" on public.user_prompts for select using (user_id = auth.uid());

-- Nachträglich einsortieren (für einen Nutzer); gibt die Anzahl neuer Zuordnungen zurück
create or replace function public.apply_wishlist_folders(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  insert into public.folder_entries (user_id, folder_id, card_id)
  select distinct c.user_id, fe.folder_id, c.id
  from public.cards c
  join public.wishlist w on w.user_id = c.user_id
   and lower(split_part(w.name, ' // ', 1)) = lower(split_part(c.name, ' // ', 1))
  join public.folder_entries fe on fe.wishlist_id = w.id
  join public.folders f on f.id = fe.folder_id and f.user_id = c.user_id
  where c.user_id = p_user
  on conflict (folder_id, card_id) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.apply_wishlist_folders(uuid) from public, anon, authenticated;

-- Antwort geben (nur auf eigene, offene Fragen)
create or replace function public.answer_user_prompt(p_id uuid, p_answer boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.user_prompts;
  v_done integer := null;
begin
  select * into p from public.user_prompts where id = p_id and user_id = auth.uid() for update;
  if p.id is null then raise exception 'Frage nicht gefunden'; end if;
  if p.answered_at is not null then raise exception 'Schon beantwortet'; end if;
  update public.user_prompts set answered_at = now(), answer = p_answer where id = p_id;
  if p_answer and p.kind = 'wishlist_folders_backfill' then
    v_done := public.apply_wishlist_folders(auth.uid());
  end if;
  return jsonb_build_object('kind', p.kind, 'asked_by', p.asked_by, 'answer', p_answer, 'applied', v_done);
end;
$$;
revoke all on function public.answer_user_prompt(uuid, boolean) from public, anon;
grant execute on function public.answer_user_prompt(uuid, boolean) to authenticated;
