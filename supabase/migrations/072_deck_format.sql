-- 072: Format je Deck (Schlüssel wie bei Scryfall, siehe lib/deckFormats.ts).
-- Bestehende Decks bleiben Commander-Decks. Rückwärtskompatibel, idempotent.
alter table public.decks add column if not exists format text not null default 'commander';
alter table public.decks drop constraint if exists decks_format_check;
alter table public.decks add constraint decks_format_check
  check (format in ('commander', 'brawl', 'standardbrawl', 'paupercommander', 'duel'));
