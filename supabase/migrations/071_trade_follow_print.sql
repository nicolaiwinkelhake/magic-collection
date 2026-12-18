-- ============================================================
-- Migration 071 – Trade-Karten folgen dem Druckwechsel
-- Ändert der Besitzer in seiner Sammlung Druck oder Foil einer Karte, passten
-- offene/vereinbarte Trades nicht mehr („Getauscht“ scheiterte an
-- trade_check_stock, die Karte galt als nicht vorhanden).
--  * trade_items_follow_print(old, old_foil, new, new_foil, image): Reicht der
--    Bestand des alten Drucks nicht mehr für alle offenen/vereinbarten Trades
--    des Aufrufers, werden die Positionen (neueste Trades zuerst) auf den neuen
--    Druck umgehängt – mit eventuell schon vorhandener Position desselben
--    Drucks im selben Trade zusammengelegt. Name und vereinbarter Preis
--    bleiben. Gibt die Zahl der umgehängten Positionen zurück.
-- Rückwärtskompatibel, idempotent.
-- ============================================================
create or replace function public.trade_items_follow_print(
  p_old_sid uuid, p_old_foil boolean, p_new_sid uuid, p_new_foil boolean, p_image_url text default null
)
returns int
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_user uuid := auth.uid();
  owned_old int;
  needed int;
  it record;
  dup uuid;
  moved int := 0;
begin
  if v_user is null then raise exception 'Nicht angemeldet'; end if;
  if p_old_sid = p_new_sid and p_old_foil = p_new_foil then return 0; end if;
  perform pg_advisory_xact_lock(hashtext('trade_reserve:' || v_user::text));

  select coalesce(sum(quantity), 0) into owned_old
    from public.cards where user_id = v_user and scryfall_id = p_old_sid and foil = p_old_foil;
  select coalesce(sum(ti.quantity), 0) into needed
    from public.trade_items ti join public.trades t on t.id = ti.trade_id
    where t.status in ('pending', 'accepted')
      and ti.from_user_id = v_user and ti.scryfall_id = p_old_sid and ti.foil = p_old_foil;

  for it in
    select ti.id, ti.trade_id, ti.quantity
      from public.trade_items ti join public.trades t on t.id = ti.trade_id
      where t.status in ('pending', 'accepted')
        and ti.from_user_id = v_user and ti.scryfall_id = p_old_sid and ti.foil = p_old_foil
      order by t.created_at desc, ti.id
  loop
    exit when needed <= owned_old;
    select id into dup from public.trade_items
      where trade_id = it.trade_id and from_user_id = v_user and scryfall_id = p_new_sid and foil = p_new_foil and id <> it.id
      limit 1;
    if dup is not null then
      update public.trade_items set quantity = quantity + it.quantity where id = dup;
      delete from public.trade_items where id = it.id;
    else
      update public.trade_items
        set scryfall_id = p_new_sid, foil = p_new_foil, image_url = coalesce(p_image_url, image_url)
        where id = it.id;
    end if;
    needed := needed - it.quantity;
    moved := moved + 1;
  end loop;
  return moved;
end;
$fn$;
revoke all on function public.trade_items_follow_print(uuid, boolean, uuid, boolean, text) from public, anon;
grant execute on function public.trade_items_follow_print(uuid, boolean, uuid, boolean, text) to authenticated;
