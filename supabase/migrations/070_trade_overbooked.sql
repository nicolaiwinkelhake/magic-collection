-- ============================================================
-- Migration 070 – Überbuchte Karten auflösen
-- Vor 068 konnte dieselbe Karte in mehreren vereinbarten Trades stecken,
-- obwohl der Besitzer nur ein Exemplar hat. Diese Migration:
--  * trade_check_reserved(): sperrt je Besitzer (Advisory-Lock), damit zwei
--    gleichzeitig angenommene Trades dasselbe Exemplar nicht doppelt binden.
--    Sonst wie 068.
--  * release_trade_item(p_item_id): Der Besitzer nimmt eine überbuchte Karte
--    (mehr vereinbart als vorhanden) aus einem vereinbarten Trade heraus.
--    Die Karte landet bei den abgelehnten Karten, last_change zeigt dem
--    Partner „− Karte“. Bleibt nichts übrig, ist der Trade abgesagt.
-- Rückwärtskompatibel, idempotent.
-- ============================================================
create or replace function public.trade_check_reserved(p_trade_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  it public.trade_items;
  owned int;
  bound int;
begin
  -- Besitzer in fester Reihenfolge sperren (kein Deadlock zwischen zwei Annahmen)
  perform pg_advisory_xact_lock(hashtext('trade_reserve:' || u::text))
    from (select distinct from_user_id u from public.trade_items where trade_id = p_trade_id order by 1) s;
  for it in select * from public.trade_items where trade_id = p_trade_id loop
    select coalesce(sum(c.quantity), 0) into owned
      from public.cards c
      where c.user_id = it.from_user_id and c.scryfall_id = it.scryfall_id and c.foil = it.foil;
    select coalesce(sum(o.quantity), 0) into bound
      from public.trade_items o
      join public.trades t on t.id = o.trade_id
      where t.status = 'accepted' and t.id <> p_trade_id
        and o.from_user_id = it.from_user_id and o.scryfall_id = it.scryfall_id and o.foil = it.foil;
    if owned - bound < it.quantity then
      raise exception '„%“ ist schon in einem anderen vereinbarten Trade – nicht mehr genug Exemplare frei', it.name;
    end if;
  end loop;
end;
$fn$;
revoke all on function public.trade_check_reserved(uuid) from public, anon, authenticated;

create or replace function public.release_trade_item(p_item_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $fn$
declare
  it public.trade_items;
  t public.trades;
  owned int;
  bound int;
  v_left int;
begin
  select * into it from public.trade_items where id = p_item_id;
  if it.id is null then raise exception 'Karte nicht gefunden'; end if;
  select * into t from public.trades where id = it.trade_id for update;
  if it.from_user_id <> auth.uid() then
    raise exception 'Nur der Besitzer kann seine Karte herausnehmen';
  end if;
  if t.status <> 'accepted' then
    raise exception 'Nur bei vereinbarten Trades – offene Trades einfach bearbeiten';
  end if;
  perform pg_advisory_xact_lock(hashtext('trade_reserve:' || it.from_user_id::text));
  select coalesce(sum(c.quantity), 0) into owned
    from public.cards c
    where c.user_id = it.from_user_id and c.scryfall_id = it.scryfall_id and c.foil = it.foil;
  select coalesce(sum(o.quantity), 0) into bound
    from public.trade_items o
    join public.trades x on x.id = o.trade_id
    where x.status = 'accepted'
      and o.from_user_id = it.from_user_id and o.scryfall_id = it.scryfall_id and o.foil = it.foil;
  if bound <= owned then
    raise exception '„%“ ist nicht überbucht – zum Ändern den Trade absagen', it.name;
  end if;

  insert into public.trade_declined_items (trade_id, name, scryfall_id, from_user_id, quantity, image_url, foil, price_eur_at_trade)
    values (it.trade_id, it.name, it.scryfall_id, it.from_user_id, it.quantity, it.image_url, it.foil, it.price_eur_at_trade);
  delete from public.trade_items where id = p_item_id;
  select count(*) into v_left from public.trade_items where trade_id = t.id;
  update public.trades
    set last_change = jsonb_build_object('by', auth.uid(), 'at', now(), 'added', '[]'::jsonb,
          'removed', jsonb_build_array(jsonb_build_object(
            'name', it.name, 'foil', it.foil, 'quantity', it.quantity, 'from_user_id', it.from_user_id,
            'scryfall_id', it.scryfall_id, 'image_url', it.image_url, 'price', it.price_eur_at_trade))),
        status = case when v_left = 0 then 'cancelled' else status end,
        resolved_at = case when v_left = 0 then now() else resolved_at end
    where id = t.id;
  return v_left;
end;
$fn$;
revoke all on function public.release_trade_item(uuid) from public, anon;
grant execute on function public.release_trade_item(uuid) to authenticated;
