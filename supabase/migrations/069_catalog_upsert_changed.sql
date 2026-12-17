-- ============================================================
-- Migration 069 – Katalog: nur geänderte Drucke schreiben
-- Der Abgleich schrieb bei jedem Lauf alle ~111.000 Zeilen neu, auch die
-- unveränderten (updated_at war immer neu). Beim Abgleich von Hand am
-- 17.12. (morgens) lastete das die Datenbank so aus, dass andere Abfragen,
-- z. B. das Laden der Sammlung, nach 8 s abbrachen.
-- catalog_upsert fügt neue Drucke ein und aktualisiert bestehende nur, wenn
-- sich ein Feld wirklich geändert hat (meist der Preis). name_de bleibt
-- unberührt (pflegt catalog_set_names), updated_at = letzte Änderung.
-- Rückgabe: Anzahl eingefügter oder geänderter Zeilen.
-- ============================================================
create or replace function public.catalog_upsert(p jsonb)
returns integer
language sql
security definer
set search_path = public
as $$
  with src as (
    select * from jsonb_populate_recordset(null::public.catalog_cards, coalesce(p, '[]'::jsonb))
  ), up as (
    insert into public.catalog_cards as c (
      id, oracle_id, name, lang, set, set_name, collector_number, rarity, layout, type_line,
      mana_cost, cmc, colors, color_identity, oracle_text, power, toughness, image_url, eur,
      eur_foil, released_at, cardmarket_id, frame, border_color, full_art, promo, finishes,
      produced_mana, edhrec_rank, game_changer, set_type, frame_effects, promo_types,
      variation, oversized, textless, updated_at
    )
    select
      id, oracle_id, name, lang, set, set_name, collector_number, rarity, layout, type_line,
      mana_cost, cmc, colors, color_identity, oracle_text, power, toughness, image_url, eur,
      eur_foil, released_at, cardmarket_id, frame, border_color, full_art, promo, finishes,
      produced_mana, edhrec_rank, game_changer, set_type, frame_effects, promo_types,
      variation, oversized, textless, coalesce(updated_at, now())
    from src
    on conflict (id) do update set
      oracle_id = excluded.oracle_id, name = excluded.name, lang = excluded.lang,
      set = excluded.set, set_name = excluded.set_name, collector_number = excluded.collector_number,
      rarity = excluded.rarity, layout = excluded.layout, type_line = excluded.type_line,
      mana_cost = excluded.mana_cost, cmc = excluded.cmc, colors = excluded.colors,
      color_identity = excluded.color_identity, oracle_text = excluded.oracle_text,
      power = excluded.power, toughness = excluded.toughness, image_url = excluded.image_url,
      eur = excluded.eur, eur_foil = excluded.eur_foil, released_at = excluded.released_at,
      cardmarket_id = excluded.cardmarket_id, frame = excluded.frame,
      border_color = excluded.border_color, full_art = excluded.full_art, promo = excluded.promo,
      finishes = excluded.finishes, produced_mana = excluded.produced_mana,
      edhrec_rank = excluded.edhrec_rank, game_changer = excluded.game_changer,
      set_type = excluded.set_type, frame_effects = excluded.frame_effects,
      promo_types = excluded.promo_types, variation = excluded.variation,
      oversized = excluded.oversized, textless = excluded.textless,
      updated_at = excluded.updated_at
    where (
      c.oracle_id, c.name, c.lang, c.set, c.set_name, c.collector_number, c.rarity, c.layout,
      c.type_line, c.mana_cost, c.cmc, c.colors, c.color_identity, c.oracle_text, c.power,
      c.toughness, c.image_url, c.eur, c.eur_foil, c.released_at, c.cardmarket_id, c.frame,
      c.border_color, c.full_art, c.promo, c.finishes, c.produced_mana, c.edhrec_rank,
      c.game_changer, c.set_type, c.frame_effects, c.promo_types, c.variation, c.oversized,
      c.textless
    ) is distinct from (
      excluded.oracle_id, excluded.name, excluded.lang, excluded.set, excluded.set_name,
      excluded.collector_number, excluded.rarity, excluded.layout, excluded.type_line,
      excluded.mana_cost, excluded.cmc, excluded.colors, excluded.color_identity,
      excluded.oracle_text, excluded.power, excluded.toughness, excluded.image_url, excluded.eur,
      excluded.eur_foil, excluded.released_at, excluded.cardmarket_id, excluded.frame,
      excluded.border_color, excluded.full_art, excluded.promo, excluded.finishes,
      excluded.produced_mana, excluded.edhrec_rank, excluded.game_changer, excluded.set_type,
      excluded.frame_effects, excluded.promo_types, excluded.variation, excluded.oversized,
      excluded.textless
    )
    returning 1
  )
  select count(*)::integer from up;
$$;

revoke all on function public.catalog_upsert(jsonb) from public, anon, authenticated;
grant execute on function public.catalog_upsert(jsonb) to service_role;
