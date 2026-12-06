-- ============================================================
-- Migration 057 – Neue Filter (Filter-Blatt)
-- * cards.color_identity: Farbidentität (Commander) je Sammlungskarte, aus
--   dem Katalog; ein Trigger füllt sie bei neuen Karten / anderem Druck.
-- * catalog_browse: Farbmodus (genau / enthält / Farbidentität), mehrere
--   Typen, Manawerte, Seltenheiten, Preisstufen, Sortierung „Neueste“
--   (Erscheinungsdatum) und Reihenfolge. Alte Parameter bleiben gültig.
-- ============================================================
alter table public.cards add column if not exists color_identity text[];

update public.cards c set color_identity = k.color_identity
  from public.catalog_cards k
 where k.id = c.scryfall_id and c.color_identity is null and k.color_identity is not null;

create or replace function public.cards_fill_color_identity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.scryfall_id is not null and (tg_op = 'INSERT' or new.scryfall_id is distinct from old.scryfall_id or new.color_identity is null) then
    select k.color_identity into new.color_identity from public.catalog_cards k where k.id = new.scryfall_id;
  end if;
  return new;
end;
$$;
drop trigger if exists cards_color_identity on public.cards;
create trigger cards_color_identity before insert or update of scryfall_id on public.cards
  for each row execute function public.cards_fill_color_identity();

drop function if exists public.catalog_browse(text, boolean, text[], text, text, text, text, integer, integer);
create function public.catalog_browse(
  p_search text default '', p_in_text boolean default false, p_colors text[] default '{}', p_rarity text default '',
  p_type text default '', p_set text default '', p_sort text default 'popular', p_limit integer default 60, p_offset integer default 0,
  p_color_mode text default 'exact', p_types text[] default '{}', p_cmc integer[] default '{}', p_rarities text[] default '{}',
  p_prices text[] default '{}', p_desc boolean default null)
returns table(id uuid, oracle_id uuid, name text, name_de text, type_line text, oracle_text text, mana_cost text, cmc real,
  colors text[], rarity text, set text, set_name text, collector_number text, image_url text, eur numeric, eur_foil numeric,
  edhrec_rank integer, total bigint)
language sql
stable security definer
set search_path = public
set work_mem = '32MB'
as $$
  with q as (
    select lower(trim(coalesce(p_search, ''))) as s, lower(trim(coalesce(p_type, ''))) as t, lower(trim(coalesce(p_set, ''))) as st,
      coalesce(p_desc, p_sort in ('price', 'newest')) as d,
      coalesce(array_remove(p_types, 'legendary'), '{}') as main_types,
      coalesce('legendary' = any(p_types), false) as legendary
  ),
  words as (
    select array(select w from unnest(regexp_split_to_array((select s from q), '\s+')) w where w <> '') as ws
  ),
  base as (
    select o.id, o.oracle_id, o.name, o.name_de, o.type_line, o.oracle_text, o.mana_cost, o.cmc, o.colors, o.color_identity, o.rarity,
      o.set, o.set_name, o.collector_number, o.image_url, o.eur, o.eur_foil, o.edhrec_rank, o.released_at, o.search
    from catalog_oracle o, q where q.st = ''
    union all
    select * from (
      select distinct on (c.oracle_id) c.id, c.oracle_id, c.name, c.name_de, c.type_line, c.oracle_text, c.mana_cost, c.cmc, c.colors,
        c.color_identity, c.rarity, c.set, c.set_name, c.collector_number, c.image_url, c.eur, c.eur_foil, c.edhrec_rank, c.released_at,
        lower(c.name || ' ' || coalesce(c.name_de, '') || ' ' || coalesce(c.type_line, '') || ' ' || coalesce(c.oracle_text, '')) as search
      from catalog_cards c, q
      where q.st <> '' and c.set = q.st and c.oracle_id is not null and coalesce(c.layout, '') not in ('art_series', 'emblem')
      order by c.oracle_id, length(c.collector_number), c.collector_number
    ) per_set
  ),
  hits as (
    select b.*, coalesce(b.eur, b.eur_foil) as pr from base b, q, words
    where (q.s = '' or (
            case when p_in_text then (select bool_and(b.search like '%' || w || '%') from unnest(words.ws) w)
                 else lower(b.name) like '%' || q.s || '%' or lower(coalesce(b.name_de, '')) like '%' || q.s || '%' end))
      and (coalesce(cardinality(p_colors), 0) = 0
        or (p_colors = '{C}'::text[] and (case when p_color_mode = 'identity' then coalesce(cardinality(b.color_identity), 0) = 0
                                               else coalesce(cardinality(b.colors), 0) = 0 end))
        or (p_colors <> '{C}'::text[] and (case p_color_mode
              when 'contains' then coalesce(b.colors, '{}') @> p_colors
              when 'identity' then coalesce(b.color_identity, '{}') <@ p_colors
              else coalesce(b.colors, '{}') @> p_colors and coalesce(cardinality(b.colors), 0) = cardinality(p_colors) end)))
      and (coalesce(p_rarity, '') = '' or b.rarity = p_rarity)
      and (coalesce(cardinality(p_rarities), 0) = 0 or b.rarity = any(p_rarities))
      and (q.t = '' or lower(coalesce(b.type_line, '')) like '%' || q.t || '%')
      and (cardinality(q.main_types) = 0 or exists (select 1 from unnest(q.main_types) ty where lower(coalesce(b.type_line, '')) like '%' || ty || '%'))
      and (not q.legendary or lower(coalesce(b.type_line, '')) like '%legendary%')
      and (coalesce(cardinality(p_cmc), 0) = 0 or least(floor(coalesce(b.cmc, 0)), 6)::int = any(p_cmc))
      and (coalesce(cardinality(p_prices), 0) = 0 or (coalesce(b.eur, b.eur_foil) is not null and (
            ('lt1' = any(p_prices) and coalesce(b.eur, b.eur_foil) < 1)
         or ('1to5' = any(p_prices) and coalesce(b.eur, b.eur_foil) >= 1 and coalesce(b.eur, b.eur_foil) < 5)
         or ('5to20' = any(p_prices) and coalesce(b.eur, b.eur_foil) >= 5 and coalesce(b.eur, b.eur_foil) < 20)
         or ('gt20' = any(p_prices) and coalesce(b.eur, b.eur_foil) >= 20))))
  ),
  ranked as (
    select h.*,
      case when coalesce(cardinality(h.colors), 0) = 0 then 6 when cardinality(h.colors) > 1 then 5
           else array_position(array['W', 'U', 'B', 'R', 'G'], h.colors[1]) - 1 end as crank,
      lpad(regexp_replace(h.collector_number, '\D', '', 'g'), 5, '0') as cnum
    from hits h
  )
  select r.id, r.oracle_id, r.name, r.name_de, r.type_line, r.oracle_text, r.mana_cost, r.cmc, r.colors, r.rarity, r.set, r.set_name,
    r.collector_number, r.image_url, r.eur, r.eur_foil, r.edhrec_rank, count(*) over () as total
  from ranked r, q
  order by
    case when p_sort = 'color' and not q.d then r.crank end,
    case when p_sort = 'color' and q.d then r.crank end desc,
    case when p_sort = 'cmc' and not q.d then r.cmc end,
    case when p_sort = 'cmc' and q.d then r.cmc end desc,
    case when p_sort = 'price' and not q.d then coalesce(r.pr, 0) end,
    case when p_sort = 'price' and q.d then coalesce(r.pr, 0) end desc,
    case when p_sort = 'set' and not q.d then r.set end,
    case when p_sort = 'set' and not q.d then r.cnum end,
    case when p_sort = 'set' and q.d then r.set end desc,
    case when p_sort = 'set' and q.d then r.cnum end desc,
    case when p_sort = 'newest' and not q.d then r.released_at end,
    case when p_sort = 'newest' and q.d then r.released_at end desc nulls last,
    case when p_sort = 'popular' and not q.d then coalesce(r.edhrec_rank, 999999) end,
    case when p_sort = 'popular' and q.d then coalesce(r.edhrec_rank, 999999) end desc,
    case when p_sort = 'name' and q.d then r.name end desc,
    r.name
  limit least(greatest(p_limit, 1), 120) offset greatest(p_offset, 0);
$$;
revoke all on function public.catalog_browse(text, boolean, text[], text, text, text, text, integer, integer, text, text[], integer[], text[], text[], boolean) from public, anon;
grant execute on function public.catalog_browse(text, boolean, text[], text, text, text, text, integer, integer, text, text[], integer[], text[], text[], boolean) to authenticated;
