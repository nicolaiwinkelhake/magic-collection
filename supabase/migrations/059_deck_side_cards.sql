-- 059: Side Deck je Deck. Eigene Tabelle (statt Spalte in deck_cards), damit
-- Analyse, Legalität, Bracket, Vorschläge, Deckwert und Sammlungs-Markierungen
-- unverändert nur das eigentliche Deck sehen.
create table if not exists public.deck_side_cards (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references public.decks(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  scryfall_id uuid,
  name text not null,
  image_url text,
  mana_cost text,
  cmc numeric,
  type_line text,
  colors text[],
  color_identity text[],
  produced_mana text[],
  oracle_text text,
  price_eur numeric,
  price_eur_foil numeric,
  set_code text,
  collector_number text,
  foil boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists deck_side_cards_deck on public.deck_side_cards (deck_id);

alter table public.deck_side_cards enable row level security;
drop policy if exists "Side Deck: eigene Karten" on public.deck_side_cards;
create policy "Side Deck: eigene Karten" on public.deck_side_cards
  for all using (auth.uid() = user_id) with check (
    auth.uid() = user_id and exists (select 1 from public.decks d where d.id = deck_id and d.user_id = auth.uid())
  );

-- Karten zwischen Deck und Side Deck verschieben (atomar, nur eigene Karten,
-- der Commander bleibt im Deck). p_to: 'side' = Deck → Side Deck, 'main' = zurück.
create or replace function public.move_deck_cards(p_deck uuid, p_ids uuid[], p_to text)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  n integer := 0;
begin
  if not exists (select 1 from decks where id = p_deck and user_id = auth.uid()) then
    raise exception 'Deck nicht gefunden';
  end if;
  if p_to = 'side' then
    with moved as (
      delete from deck_cards
      where deck_id = p_deck and user_id = auth.uid() and id = any(p_ids) and not is_commander
      returning *
    )
    insert into deck_side_cards (deck_id, user_id, scryfall_id, name, image_url, mana_cost, cmc, type_line, colors,
      color_identity, produced_mana, oracle_text, price_eur, price_eur_foil, set_code, collector_number, foil)
    select deck_id, user_id, scryfall_id, name, image_url, mana_cost, cmc, type_line, colors,
      color_identity, produced_mana, oracle_text, price_eur, price_eur_foil, set_code, collector_number, coalesce(foil, false)
    from moved;
    get diagnostics n = row_count;
  elsif p_to = 'main' then
    with moved as (
      delete from deck_side_cards
      where deck_id = p_deck and user_id = auth.uid() and id = any(p_ids)
      returning *
    )
    insert into deck_cards (deck_id, user_id, scryfall_id, name, image_url, mana_cost, cmc, type_line, colors,
      color_identity, produced_mana, oracle_text, price_eur, price_eur_foil, set_code, collector_number, foil, is_commander)
    select deck_id, user_id, scryfall_id, name, image_url, mana_cost, cmc, type_line, colors,
      color_identity, produced_mana, oracle_text, price_eur, price_eur_foil, set_code, collector_number, foil, false
    from moved;
    get diagnostics n = row_count;
  else
    raise exception 'Ziel muss main oder side sein';
  end if;
  return n;
end;
$$;
revoke all on function public.move_deck_cards(uuid, uuid[], text) from public, anon;
grant execute on function public.move_deck_cards(uuid, uuid[], text) to authenticated;
