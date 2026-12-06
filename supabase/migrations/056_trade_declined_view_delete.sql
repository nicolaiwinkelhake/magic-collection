-- ============================================================
-- Migration 056 – Abgelehnte Karten im Trade anzeigen, Trades löschen
-- * trade_declined_items merkt sich Bild, Foil und Preis, my_trades liefert
--   sie als declined_items mit (Anzeige durchgestrichen im Trade).
-- * delete_trade: abgelehnte/zurückgezogene Trades ausblenden. Jede Seite
--   löscht für sich (hidden_for); haben beide gelöscht, wird der Trade
--   endgültig entfernt.
-- ============================================================
alter table public.trade_declined_items
  add column if not exists image_url text,
  add column if not exists foil boolean not null default false,
  add column if not exists price_eur_at_trade numeric;

update public.trade_declined_items d
   set image_url = c.image_url, price_eur_at_trade = coalesce(d.price_eur_at_trade, c.eur)
  from public.catalog_cards c
 where d.image_url is null and c.id = d.scryfall_id;

alter table public.trades add column if not exists hidden_for uuid[] not null default '{}';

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
  update public.trades set status = 'accepted', resolved_at = now() where id = p_trade_id;
end;
$$;

drop function if exists public.my_trades();
create function public.my_trades()
returns table(id uuid, status text, name text, note text, created_at timestamptz, resolved_at timestamptz,
  completed_at timestamptz, proposer_id uuid, partner_id uuid, awaiting_id uuid, proposer_email text,
  partner_email text, i_am_proposer boolean, items jsonb, declined_items jsonb)
language sql
security definer
set search_path = public
as $$
  select t.id, t.status, t.name, t.note, t.created_at, t.resolved_at, t.completed_at, t.proposer_id, t.partner_id,
    coalesce(t.awaiting_id, t.partner_id), pu.email, au.email,
    (t.proposer_id = auth.uid()),
    coalesce((select jsonb_agg(jsonb_build_object(
        'id', ti.id, 'name', ti.name, 'image_url', ti.image_url, 'foil', ti.foil, 'quantity', ti.quantity,
        'price', ti.price_eur_at_trade, 'from_user_id', ti.from_user_id, 'scryfall_id', ti.scryfall_id
      ) order by ti.name) from public.trade_items ti where ti.trade_id = t.id), '[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object(
        'name', d.name, 'image_url', d.image_url, 'foil', d.foil, 'quantity', d.quantity,
        'price', d.price_eur_at_trade, 'from_user_id', d.from_user_id, 'scryfall_id', d.scryfall_id
      ) order by d.name) from public.trade_declined_items d where d.trade_id = t.id), '[]'::jsonb)
  from public.trades t
  join auth.users pu on pu.id = t.proposer_id
  join auth.users au on au.id = t.partner_id
  where (t.proposer_id = auth.uid() or t.partner_id = auth.uid())
    and not (auth.uid() = any(t.hidden_for))
  order by t.created_at desc;
$$;
revoke all on function public.my_trades() from public, anon;
grant execute on function public.my_trades() to authenticated;

create or replace function public.delete_trade(p_trade_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.trades;
  v_user uuid := auth.uid();
  v_other uuid;
begin
  select * into t from public.trades where id = p_trade_id for update;
  if t.id is null then raise exception 'Trade nicht gefunden'; end if;
  if v_user is null or v_user not in (t.proposer_id, t.partner_id) then
    raise exception 'Keine Berechtigung für diesen Trade';
  end if;
  if t.status not in ('declined', 'cancelled') then
    raise exception 'Nur abgelehnte oder zurückgezogene Trades lassen sich löschen';
  end if;
  v_other := case when v_user = t.proposer_id then t.partner_id else t.proposer_id end;
  if v_other = any(t.hidden_for) then
    delete from public.trades where id = p_trade_id;
    return 'deleted';
  end if;
  update public.trades set hidden_for = array_append(array_remove(hidden_for, v_user), v_user) where id = p_trade_id;
  return 'hidden';
end;
$$;
revoke all on function public.delete_trade(uuid) from public, anon;
grant execute on function public.delete_trade(uuid) to authenticated;

-- Wird eine abgelehnte Karte beim Bearbeiten wieder aufgenommen, verschwindet
-- sie aus den abgelehnten (edit_trade aus 055, nur diese Zeile ergänzt).
do $$
declare d text;
begin
  d := pg_get_functiondef('public.edit_trade(uuid, text, text, uuid[], jsonb)'::regprocedure);
  if position('trade_declined_items' in d) = 0 then
    d := replace(d, '    v_changed := v_changed + 1;
  end loop;', '    delete from public.trade_declined_items
      where trade_id = p_trade_id and from_user_id = v_from
        and (scryfall_id = (r->>''scryfall_id'')::uuid or lower(name) = lower(r->>''name''));
    v_changed := v_changed + 1;
  end loop;');
    if position('trade_declined_items' in d) = 0 then raise exception 'edit_trade: Stelle nicht gefunden'; end if;
    execute d;
  end if;
end $$;
