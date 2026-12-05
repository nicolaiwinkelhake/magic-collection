-- ============================================================
-- Migration 055 – Trades benennen und bearbeiten
-- - trades.name: optionaler Name (max. 80 Zeichen)
-- - trades.awaiting_id: wer als Nächstes zustimmen muss. Anfangs der Partner;
--   ändert eine Seite Karten (Gegenangebot), muss die jeweils andere zustimmen.
-- - edit_trade(): Name/Notiz ändern, Positionen entfernen/hinzufügen
--   (offen oder vereinbart; Kartenänderung → wieder „offen“, andere Seite dran)
-- - accept_trade/decline_trade richten sich nach awaiting_id
-- - my_trades liefert name und awaiting_id
-- ============================================================
alter table public.trades add column if not exists name text;
alter table public.trades add column if not exists awaiting_id uuid references auth.users(id) on delete cascade;
update public.trades set awaiting_id = partner_id where awaiting_id is null;

create or replace function public.edit_trade(
  p_trade_id uuid,
  p_name text default null,
  p_note text default null,
  p_remove uuid[] default '{}',
  p_add jsonb default '[]'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $fn$
declare
  t public.trades;
  v_user uuid := auth.uid();
  v_other uuid;
  v_changed int := 0;
  v_n int;
  r jsonb;
  v_from uuid;
  v_qty int;
begin
  select * into t from public.trades where id = p_trade_id for update;
  if t.id is null then raise exception 'Trade nicht gefunden'; end if;
  if v_user is null or v_user not in (t.proposer_id, t.partner_id) then
    raise exception 'Keine Berechtigung für diesen Trade';
  end if;
  if t.status not in ('pending', 'accepted') then
    raise exception 'Dieser Trade kann nicht mehr bearbeitet werden';
  end if;
  v_other := case when v_user = t.proposer_id then t.partner_id else t.proposer_id end;

  if p_name is not null then
    update public.trades set name = nullif(left(btrim(p_name), 80), '') where id = p_trade_id;
  end if;
  if p_note is not null then
    update public.trades set note = nullif(left(btrim(p_note), 500), '') where id = p_trade_id;
  end if;

  if coalesce(cardinality(p_remove), 0) > 0 then
    delete from public.trade_items where trade_id = p_trade_id and id = any(p_remove);
    get diagnostics v_n = row_count;
    v_changed := v_changed + v_n;
  end if;

  for r in select * from jsonb_array_elements(coalesce(p_add, '[]'::jsonb)) loop
    v_from := (r->>'from_user_id')::uuid;
    if v_from is null or v_from not in (t.proposer_id, t.partner_id) then
      raise exception 'Ungültige Karte im Trade';
    end if;
    v_qty := greatest(1, least(999, coalesce((r->>'quantity')::int, 1)));
    update public.trade_items set quantity = quantity + v_qty
      where trade_id = p_trade_id and from_user_id = v_from
        and scryfall_id = (r->>'scryfall_id')::uuid and foil = coalesce((r->>'foil')::boolean, false);
    if not found then
      insert into public.trade_items (trade_id, from_user_id, scryfall_id, name, image_url, foil, quantity, price_eur_at_trade)
      values (p_trade_id, v_from, (r->>'scryfall_id')::uuid, r->>'name', r->>'image_url',
              coalesce((r->>'foil')::boolean, false), v_qty, (r->>'price')::numeric);
    end if;
    v_changed := v_changed + 1;
  end loop;

  if not exists (select 1 from public.trade_items where trade_id = p_trade_id) then
    raise exception 'Mindestens eine Karte muss im Trade bleiben';
  end if;

  if v_changed > 0 then
    -- Gegenangebot: wieder offen, jetzt muss die andere Seite zustimmen
    update public.trades set status = 'pending', resolved_at = null, awaiting_id = v_other where id = p_trade_id;
    return v_other;
  end if;
  return null;
end;
$fn$;
revoke all on function public.edit_trade(uuid, text, text, uuid[], jsonb) from public, anon;
grant execute on function public.edit_trade(uuid, text, text, uuid[], jsonb) to authenticated;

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
  if coalesce(t.awaiting_id, t.partner_id) <> auth.uid() then
    raise exception 'Nur dein Handelspartner kann diesen Stand annehmen';
  end if;
  if t.status <> 'pending' then
    raise exception 'Dieser Trade ist nicht mehr offen';
  end if;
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
  elsif auth.uid() = coalesce(t.awaiting_id, t.partner_id) then
    update public.trades set status = 'declined', resolved_at = now() where id = p_trade_id;
  else
    update public.trades set status = 'cancelled', resolved_at = now() where id = p_trade_id;
  end if;
end;
$fn$;
revoke all on function public.decline_trade(uuid) from public, anon;
grant execute on function public.decline_trade(uuid) to authenticated;

drop function if exists public.my_trades();
create function public.my_trades()
returns table (id uuid, status text, name text, note text, created_at timestamptz, resolved_at timestamptz, completed_at timestamptz,
  proposer_id uuid, partner_id uuid, awaiting_id uuid, proposer_email text, partner_email text, i_am_proposer boolean, items jsonb)
language sql
security definer
set search_path = public
as $fn$
  select t.id, t.status, t.name, t.note, t.created_at, t.resolved_at, t.completed_at, t.proposer_id, t.partner_id,
    coalesce(t.awaiting_id, t.partner_id), pu.email, au.email,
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
