-- Testdecks: Decks zum Ausprobieren, eigener Menüpunkt. Gleiche Tabelle,
-- nur mit Kennzeichen. Bestehende Decks bleiben normale Decks.
alter table public.decks add column if not exists is_test boolean not null default false;

-- Deck-Belegung einer geteilten Sammlung: Welche Karten des Besitzers stecken
-- in seinen Decks, Side Decks und Testdecks? Nur für Freunde, denen die
-- Sammlung freigegeben ist (wie shared_collection). Liefert nur Name, Druck,
-- Foil und Deckname – keine weiteren Deckdaten.
create or replace function public.shared_deck_usage(p_owner uuid)
returns table (deck_id uuid, deck_name text, is_test boolean, side boolean, name text, scryfall_id text, foil boolean)
language sql
stable
security definer
set search_path to 'public'
as $$
  select d.id, d.name, d.is_test, false, dc.name, dc.scryfall_id::text, dc.foil
    from public.deck_cards dc join public.decks d on d.id = dc.deck_id
   where d.user_id = p_owner
     and (p_owner = auth.uid() or exists (select 1 from public.collection_shares s where s.owner_id = p_owner and s.viewer_id = auth.uid()))
  union all
  select d.id, d.name, d.is_test, true, sc.name, sc.scryfall_id::text, sc.foil
    from public.deck_side_cards sc join public.decks d on d.id = sc.deck_id
   where d.user_id = p_owner
     and (p_owner = auth.uid() or exists (select 1 from public.collection_shares s where s.owner_id = p_owner and s.viewer_id = auth.uid()));
$$;

revoke all on function public.shared_deck_usage(uuid) from public, anon;
grant execute on function public.shared_deck_usage(uuid) to authenticated;
