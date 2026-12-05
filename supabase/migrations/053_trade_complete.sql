-- ============================================================
-- Migration 053 – Trade annehmen ≠ durchführen
-- Annehmen (Partner) heißt nur noch: „wir sind uns einig“ – Status
-- 'accepted', es werden KEINE Karten bewegt. Erst „Durchführen“ (einer der
-- beiden, nach dem echten Tausch) bucht die Karten um → Status 'completed'.
-- Ein angenommener, noch nicht durchgeführter Trade kann von beiden Seiten
-- abgesagt werden (→ 'cancelled').
-- Status: pending | accepted | completed | declined | cancelled
-- ============================================================
alter table public.trades add column if not exists completed_at timestamptz;

-- Bestand je Position prüfen (gemeinsam für Annehmen und Durchführen)
create or replace function public.trade_check_stock(p_trade_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  it public.trade_items;
  owned int;
begin
  for it in select * from public.trade_items where trade_id = p_trade_id loop
    select coalesce(sum(quantity), 0) into owned
      from public.cards
      where user_id = it.from_user_id and scryfall_id = it.scryfall_id and foil = it.foil;
    if owned < it.quantity then
      raise exception 'Nicht genügend Exemplare von "%" im Bestand', it.name;
    end if;
  end loop;
end;
$fn$;
revoke all on function public.trade_check_stock(uuid) from public, anon, authenticated;

-- Annehmen: nur Einigung, keine Kartenbewegung
create or replace function public.accept_trade(p_trade_id uuid, p_item_ids uuid[] default null)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  t public.trades;
begin
  select * into t from public.trades where id = p_trade_id for update;
  if t.id is null then raise exception 'Trade nicht gefunden'; end if;
  if t.partner_id <> auth.uid() then
    raise exception 'Nur der Handelspartner kann den Trade annehmen';
  end if;
  if t.status <> 'pending' then
    raise exception 'Dieser Trade ist nicht mehr offen';
  end if;

  -- Teilweise annehmen: nicht gewählte Karten fallen heraus (als abgelehnt merken)
  if p_item_ids is not null then
    insert into public.trade_declined_items (trade_id, name, scryfall_id, from_user_id, quantity)
      select trade_id, name, scryfall_id, from_user_id, quantity
      from public.trade_items where trade_id = p_trade_id and not (id = any(p_item_ids));
    delete from public.trade_items where trade_id = p_trade_id and not (id = any(p_item_ids));
    if not exists (select 1 from public.trade_items where trade_id = p_trade_id) then
      raise exception 'Mindestens eine Karte auswählen';
    end if;
  end if;

  perform public.trade_check_stock(p_trade_id);

  update public.trades set status = 'accepted', resolved_at = now() where id = p_trade_id;
end;
$fn$;
revoke all on function public.accept_trade(uuid, uuid[]) from public, anon;
grant execute on function public.accept_trade(uuid, uuid[]) to authenticated;

-- Durchführen: Karten wirklich umbuchen (einer der beiden Beteiligten)
create or replace function public.complete_trade(p_trade_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  t public.trades;
  it public.trade_items;
  giver public.cards;
  src public.cards;
  receiver uuid;
  remaining int;
  take int;
begin
  select * into t from public.trades where id = p_trade_id for update;
  if t.id is null then raise exception 'Trade nicht gefunden'; end if;
  if auth.uid() is null or auth.uid() not in (t.proposer_id, t.partner_id) then
    raise exception 'Keine Berechtigung für diesen Trade';
  end if;
  if t.status = 'completed' then raise exception 'Dieser Trade wurde schon durchgeführt'; end if;
  if t.status <> 'accepted' then
    raise exception 'Nur angenommene Trades können durchgeführt werden';
  end if;

  perform public.trade_check_stock(p_trade_id);

  for it in select * from public.trade_items where trade_id = p_trade_id loop
    receiver := case when it.from_user_id = t.proposer_id then t.partner_id else t.proposer_id end;

    select * into giver from public.cards
      where user_id = it.from_user_id and scryfall_id = it.scryfall_id and foil = it.foil
      limit 1;

    remaining := it.quantity;
    for src in
      select * from public.cards
        where user_id = it.from_user_id and scryfall_id = it.scryfall_id and foil = it.foil
        order by created_at
        for update
    loop
      exit when remaining <= 0;
      take := least(remaining, src.quantity);
      if take >= src.quantity then
        delete from public.cards where id = src.id;
      else
        update public.cards set quantity = quantity - take where id = src.id;
      end if;
      remaining := remaining - take;

      -- Empfänger: gleicher Druck, Foil und Sprache wie beim Geber
      update public.cards
        set quantity = quantity + take
        where user_id = receiver and scryfall_id = it.scryfall_id and foil = it.foil and language = src.language;
      if not found then
        insert into public.cards (
          user_id, scryfall_id, name, set_code, collector_number, image_url,
          mana_cost, cmc, type_line, colors, rarity, oracle_text,
          quantity, foil, language, price_eur, price_eur_foil, price_updated_at
        )
        values (
          receiver, it.scryfall_id, it.name, giver.set_code, giver.collector_number,
          coalesce(giver.image_url, it.image_url), giver.mana_cost, giver.cmc,
          giver.type_line, giver.colors, giver.rarity, giver.oracle_text,
          take, it.foil, src.language, giver.price_eur, giver.price_eur_foil, now()
        );
      end if;
    end loop;
  end loop;

  update public.trades set status = 'completed', completed_at = now() where id = p_trade_id;
end;
$fn$;
revoke all on function public.complete_trade(uuid) from public, anon;
grant execute on function public.complete_trade(uuid) to authenticated;

-- Ablehnen/Zurückziehen (offen) bzw. Absagen (angenommen, noch nicht durchgeführt)
create or replace function public.decline_trade(p_trade_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare t public.trades;
begin
  select * into t from public.trades where id = p_trade_id for update;
  if t.id is null then raise exception 'Trade nicht gefunden'; end if;
  if auth.uid() is null or auth.uid() not in (t.proposer_id, t.partner_id) then
    raise exception 'Keine Berechtigung für diesen Trade';
  end if;
  if t.status = 'accepted' then
    update public.trades set status = 'cancelled', resolved_at = now() where id = p_trade_id;
  elsif t.status <> 'pending' then
    raise exception 'Trade ist nicht mehr offen';
  elsif auth.uid() = t.partner_id then
    update public.trades set status = 'declined', resolved_at = now() where id = p_trade_id;
  else
    update public.trades set status = 'cancelled', resolved_at = now() where id = p_trade_id;
  end if;
end;
$fn$;
revoke all on function public.decline_trade(uuid) from public, anon;
grant execute on function public.decline_trade(uuid) to authenticated;

-- my_trades liefert zusätzlich completed_at
drop function if exists public.my_trades();
create function public.my_trades()
returns table (id uuid, status text, note text, created_at timestamptz, resolved_at timestamptz, completed_at timestamptz,
  proposer_id uuid, partner_id uuid, proposer_email text, partner_email text, i_am_proposer boolean, items jsonb)
language sql
security definer
set search_path = public
as $fn$
  select t.id, t.status, t.note, t.created_at, t.resolved_at, t.completed_at, t.proposer_id, t.partner_id, pu.email, au.email,
    (t.proposer_id = auth.uid()),
    coalesce((select jsonb_agg(jsonb_build_object(
        'id', ti.id, 'name', ti.name, 'image_url', ti.image_url, 'foil', ti.foil, 'quantity', ti.quantity,
        'price', ti.price_eur_at_trade, 'from_user_id', ti.from_user_id, 'scryfall_id', ti.scryfall_id
      ) order by ti.name) from public.trade_items ti where ti.trade_id = t.id), '[]'::jsonb)
  from public.trades t
  join auth.users pu on pu.id = t.proposer_id
  join auth.users au on au.id = t.partner_id
  where t.proposer_id = auth.uid() or t.partner_id = auth.uid()
  order by t.created_at desc;
$fn$;
revoke all on function public.my_trades() from public, anon;
grant execute on function public.my_trades() to authenticated;
