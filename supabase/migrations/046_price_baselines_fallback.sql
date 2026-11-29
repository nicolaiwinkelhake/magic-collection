-- ============================================================
-- Migration 046 – Frühere Preise: ältester bekannter Preis im Zeitraum
-- Viele Drucke stehen erst seit Kurzem im Preisverlauf (z. B. seit dem Import
-- Mitte November). Bisher gab es für sie bei „30 Tage“ gar keinen Vergleich.
-- Jetzt: je Stichtag der Preis an diesem Tag – oder, falls es den nicht gibt,
-- der älteste Preis danach (bis gestern). Format unverändert.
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
    select distinct on (d, h.scryfall_id) d, h.scryfall_id, h.price_eur, h.price_eur_foil
    from unnest(p_dates) d
    join public.card_price_history h
      on h.captured_on >= d and h.captured_on < current_date
     and h.scryfall_id in (select scryfall_id from mine)
    order by d, h.scryfall_id, h.captured_on
  )
  select coalesce(jsonb_object_agg(x.d, x.ids), '{}'::jsonb)
  from (
    select d::text as d, jsonb_object_agg(scryfall_id::text, jsonb_build_array(price_eur, price_eur_foil)) as ids
    from firsts group by d
  ) x;
$$;
