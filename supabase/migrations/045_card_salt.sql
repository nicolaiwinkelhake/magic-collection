-- ============================================================
-- Migration 045 – Salt-Werte von EDHREC
-- „Salt“ = wie sehr eine Karte Mitspieler nervt (EDHREC-Umfrage, Skala 0–4).
-- Einmal pro Woche aus EDHRECs Salt-Liste (~32 000 Karten) aktualisiert
-- (Katalog-Cron). Lesbar für angemeldete Nutzer, geschrieben nur vom Cron.
-- ============================================================
create table if not exists public.card_salt (
  name text primary key,
  salt numeric(4,2) not null,
  updated_at timestamptz not null default now()
);
alter table public.card_salt enable row level security;
drop policy if exists "Salt lesbar für Angemeldete" on public.card_salt;
create policy "Salt lesbar für Angemeldete" on public.card_salt
  for select to authenticated using (true);
