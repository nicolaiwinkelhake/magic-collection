-- ============================================================
-- Migration 068 – Vereinbarte Karten sind vergeben
-- Ist eine Karte in einem vereinbarten (accepted) Trade, kann sie bei
-- demselben Besitzer kein anderer mehr anfragen bzw. vereinbaren – bis der
-- Trade durchgeführt oder abgesagt ist. Gezählt wird je Druck (scryfall_id +
-- Foil) und Menge: Von zwei Exemplaren ist nach einer Vereinbarung über eines
-- das zweite weiter frei.
--  * trade_reserved(p_owner): gebundene Mengen des Besitzers – nur für ihn
--    selbst oder Freunde mit Sammlungsfreigabe; ohne Namen der anderen Seite
--    (mine = Trade, an dem der Aufrufer beteiligt ist).
--  * accept_trade prüft zusätzlich, dass genug Exemplare frei sind.
--    Sonst wie 056.
-- ============================================================
create or replace function public.trade_reserved(p_owner uuid)
returns table (scryfall_id uuid, foil boolean, quantity int, mine boolean)
language sql
stable
security definer
set search_path = public
as $fn$
  select ti.scryfall_id, ti.foil, sum(ti.quantity)::int,
    (t.proposer_id = auth.uid() or t.partner_id = auth.uid()) as mine
  from public.trade_items ti
  join public.trades t on t.id = ti.trade_id
  where t.status = 'accepted'
    and ti.from_user_id = p_owner
    and ti.scryfall_id is not null
    and (p_owner = auth.uid() or exists (
      select 1 from public.collection_shares s where s.owner_id = p_owner and s.viewer_id = auth.uid()
    ))
  group by ti.scryfall_id, ti.foil, (t.proposer_id = auth.uid() or t.partner_id = auth.uid());
$fn$;
revoke all on function public.trade_reserved(uuid) from public, anon;
grant execute on function public.trade_reserved(uuid) to authenticated;

-- Frei = Bestand minus in anderen vereinbarten Trades gebunden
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

create or replace function public.accept_trade(p_trade_id uuid, p_item_ids uuid[] default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.trades;
begin
  select * into t from public.trades where id = p_trade_id for update;
  if t.id is null then raise exception 'Trade nicht gefunden'; end if;
  if coalesce(t.awaiting_id, t.partner_id) <> auth.uid() then
    raise exception 'Nur dein Handelspartner kann diesen Stand annehmen';
  end if;
  if t.status <> 'pending' then
    raise exception 'Dieser Trade ist nicht mehr offen';
  end if;
  if p_item_ids is not null then
    insert into public.trade_declined_items (trade_id, name, scryfall_id, from_user_id, quantity, image_url, foil, price_eur_at_trade)
      select trade_id, name, scryfall_id, from_user_id, quantity, image_url, foil, price_eur_at_trade
      from public.trade_items where trade_id = p_trade_id and not (id = any(p_item_ids));
    delete from public.trade_items where trade_id = p_trade_id and not (id = any(p_item_ids));
    if not exists (select 1 from public.trade_items where trade_id = p_trade_id) then
      raise exception 'Mindestens eine Karte auswählen';
    end if;
  end if;
  perform public.trade_check_stock(p_trade_id);
  perform public.trade_check_reserved(p_trade_id);
  update public.trades set status = 'accepted', resolved_at = now() where id = p_trade_id;
end;
$$;
revoke all on function public.accept_trade(uuid, uuid[]) from public, anon;
grant execute on function public.accept_trade(uuid, uuid[]) to authenticated;
