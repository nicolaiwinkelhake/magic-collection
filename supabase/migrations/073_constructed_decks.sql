-- 073: 60-Karten-Formate – Decks ohne Commander. Rückwärtskompatibel, idempotent.
alter table public.decks alter column commander_name drop not null;
alter table public.decks drop constraint if exists decks_format_check;
alter table public.decks add constraint decks_format_check check (
  (format in ('commander', 'brawl', 'standardbrawl', 'paupercommander', 'duel') and commander_name is not null)
  or (format in ('standard', 'pioneer', 'modern', 'legacy', 'vintage', 'pauper') and commander_name is null)
);

-- Gruppenvergleich: Commander-Decks nur mit Commander-Decks vergleichen
-- (Decks ohne Commander zählten sonst über gleiche Farben mit).
create or replace function public.group_deck_staples(p_deck_id uuid)
returns table (name text, decks integer, comparable integer)
language sql
stable security definer
set search_path to 'public'
as $function$
  with target as (
    select d.id, d.commander_name, d.color_identity
    from public.decks d
    where d.id = p_deck_id
      and d.user_id in (select public.my_group_ids())
  ),
  same_commander as (
    select d.id from public.decks d, target t
    where d.id <> t.id
      and d.user_id in (select public.my_group_ids())
      and d.commander_name = t.commander_name
  ),
  comparable as (
    select id from same_commander
    union all
    select d.id from public.decks d, target t
    where not exists (select 1 from same_commander)
      and d.id <> t.id
      and d.user_id in (select public.my_group_ids())
      and d.commander_name is not null
      and t.commander_name is not null
      and coalesce(d.color_identity, '{}') @> coalesce(t.color_identity, '{}')
      and coalesce(d.color_identity, '{}') <@ coalesce(t.color_identity, '{}')
  ),
  n as (select count(*)::int as total from comparable)
  select dc.name, count(distinct dc.deck_id)::int as decks, (select total from n) as comparable
  from public.deck_cards dc
  where dc.deck_id in (select id from comparable)
    and not dc.is_commander
    and coalesce(dc.type_line, '') not ilike 'Basic Land%'
    and dc.name not in (select x.name from public.deck_cards x where x.deck_id = p_deck_id)
  group by dc.name
  order by decks desc, dc.name
  limit 40;
$function$;
