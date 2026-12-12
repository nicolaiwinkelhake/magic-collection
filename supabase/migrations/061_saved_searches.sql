-- ============================================================
-- Migration 061 – Gespeicherte Suchen
-- Im Supabase SQL-Editor ausführen. Idempotent.
--
-- Filter-Kombinationen (inkl. Sortierung und erweiterter Bedingungen)
-- unter einem Namen merken – je Bereich (Sammlung, Wunschliste, Geteilt).
-- Nur der Besitzer sieht und ändert sie.
-- ============================================================

create table if not exists public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  scope text not null check (scope in ('collection', 'wishlist', 'shared')),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  filters jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists saved_searches_user_scope_idx on public.saved_searches (user_id, scope, created_at);

alter table public.saved_searches enable row level security;

drop policy if exists "Eigene Suchen sehen" on public.saved_searches;
create policy "Eigene Suchen sehen" on public.saved_searches for select using (auth.uid() = user_id);
drop policy if exists "Eigene Suchen anlegen" on public.saved_searches;
create policy "Eigene Suchen anlegen" on public.saved_searches for insert with check (auth.uid() = user_id);
drop policy if exists "Eigene Suchen ändern" on public.saved_searches;
create policy "Eigene Suchen ändern" on public.saved_searches for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Eigene Suchen löschen" on public.saved_searches;
create policy "Eigene Suchen löschen" on public.saved_searches for delete using (auth.uid() = user_id);
