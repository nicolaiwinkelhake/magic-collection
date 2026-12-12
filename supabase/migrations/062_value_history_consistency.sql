-- ============================================================
-- Migration 062 – Wertverlauf stimmig machen
-- Im Supabase SQL-Editor ausführen. Idempotent.
--
-- 1) record_card_price überschreibt einen schon gespeicherten Tagespreis
--    nicht mehr. Vorher konnte z. B. ein Deck-Import eines Freundes tagsüber
--    die Preise "von heute" ändern – der Vergleich "seit gestern" passte dann
--    nicht mehr zum gespeicherten Sammlungswert. Verbindlich bleibt der
--    nächtliche Preislauf (apply_card_prices überschreibt weiterhin).
-- 2) snapshot_collection_value rechnet wie der nächtliche Lauf
--    (lib/valuation.ts): Zustandsfaktor, Foil-/Nicht-Foil-Ersatzpreis,
--    je Karte auf Cent gerundet – mit dem Tagespreis aus dem Preisverlauf.
-- 3) card_count: Anzahl Exemplare zum Zeitpunkt des Schnappschusses, damit
--    die Statistik "neue" und "entfernte" Karten erkennen kann.
-- ============================================================

alter table public.collection_value_history add column if not exists card_count integer;

create or replace function public.record_card_price(p_scryfall_id uuid, p_eur numeric, p_eur_foil numeric)
returns void
language sql
security definer
set search_path to 'public'
as $$
  insert into public.card_price_history (scryfall_id, captured_on, price_eur, price_eur_foil)
  values (p_scryfall_id, current_date, p_eur, p_eur_foil)
  on conflict (scryfall_id, captured_on) do nothing;
$$;

create or replace function public.snapshot_collection_value()
returns numeric
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  total numeric;
  n integer;
begin
  select
    coalesce(sum(round(
      coalesce(
        case when c.foil then coalesce(h.price_eur_foil, h.price_eur) else coalesce(h.price_eur, h.price_eur_foil) end,
        case when c.foil then coalesce(c.price_eur_foil, c.price_eur) else coalesce(c.price_eur, c.price_eur_foil) end,
        0)
      * case c.condition when 'LP' then 0.9 when 'MP' then 0.75 when 'HP' then 0.6 when 'DMG' then 0.4 else 1 end
      * c.quantity, 2)), 0),
    coalesce(sum(c.quantity), 0)
  into total, n
  from public.cards c
  left join public.card_price_history h on h.scryfall_id = c.scryfall_id and h.captured_on = current_date
  where c.user_id = auth.uid();

  insert into public.collection_value_history (user_id, captured_on, total_value_eur, card_count)
  values (auth.uid(), current_date, total, n)
  on conflict (user_id, captured_on) do update
    set total_value_eur = excluded.total_value_eur, card_count = excluded.card_count;
  return total;
end;
$$;
