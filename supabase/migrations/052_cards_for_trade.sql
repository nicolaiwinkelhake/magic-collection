-- ============================================================
-- Migration 052 – Karten zum Tauschen freigeben
-- Je Sammlungseintrag ein Häkchen „zum Tauschen freigegeben“. Freunde sehen
-- es in geteilten Sammlungen (shared_collection liefert alle Spalten von cards)
-- und können danach filtern.
-- ============================================================
alter table public.cards add column if not exists for_trade boolean not null default false;
create index if not exists cards_for_trade_idx on public.cards (user_id) where for_trade;
