-- ============================================================
-- Migration 047 – Frühere Preise schneller (je Druck Index-Suche)
-- Gleiches Ergebnis wie 046 (Preis am Stichtag oder ältester danach), aber
-- je Druck und Stichtag ein Index-Zugriff statt Sortieren des Verlaufs:
-- 66 ms statt 1,7 s – nötig für den neuen Zeitraum „gesamt“ (Stichtag weit
-- in der Vergangenheit = erster bekannter Preis).
-- ============================================================
create or replace function public.my_price_baselines(p_dates date[])
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with mine as (
    select distinct c.scryfall_id from public.cards c where c.user_id = auth.uid() and c.scryfall_id is not null
  ),
  firsts as (
    select d, m.scryfall_id, f.price_eur, f.price_eur_foil
    from unnest(p_dates) d
    cross join mine m
    cross join lateral (
      select h.price_eur, h.price_eur_foil from public.card_price_history h
      where h.scryfall_id = m.scryfall_id and h.captured_on >= d and h.captured_on < current_date
      order by h.captured_on limit 1
    ) f
  )
  select coalesce(jsonb_object_agg(x.d, x.ids), '{}'::jsonb)
  from (
    select d::text as d, jsonb_object_agg(scryfall_id::text, jsonb_build_array(price_eur, price_eur_foil)) as ids
    from firsts group by d
  ) x;
$$;
