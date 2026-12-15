-- ============================================================
-- Migration 064 – Trade-Verhandlung: letzte Änderung + Runden
-- Im Supabase SQL-Editor ausführen. Idempotent.
--
-- Die neue Trade-Ansicht zeigt, was die andere Seite zuletzt geändert hat
-- („+ Cyclonic Rift, − Swords to Plowshares“) und wie viele Runden es gab.
-- edit_trade() merkt sich dazu die Änderung in trades.last_change und zählt
-- trades.rounds hoch. Bearbeiten geht nur noch, solange der Trade offen ist –
-- ein vereinbarter Trade kann nur noch abgesagt oder durchgeführt werden.
-- my_trades() liefert die beiden neuen Felder mit.
-- ============================================================

alter table public.trades add column if not exists last_change jsonb;
alter table public.trades add column if not exists rounds int not null default 1;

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
  v_removed jsonb := '[]'::jsonb;
  v_added jsonb := '[]'::jsonb;
begin
  select * into t from public.trades where id = p_trade_id for update;
  if t.id is null then raise exception 'Trade nicht gefunden'; end if;
  if v_user is null or v_user not in (t.proposer_id, t.partner_id) then
    raise exception 'Keine Berechtigung für diesen Trade';
  end if;
  if t.status <> 'pending' then
    raise exception 'Dieser Trade ist schon vereinbart oder beendet und kann nicht mehr geändert werden';
  end if;
  v_other := case when v_user = t.proposer_id then t.partner_id else t.proposer_id end;

  if p_name is not null then
    update public.trades set name = nullif(left(btrim(p_name), 80), '') where id = p_trade_id;
  end if;
  if p_note is not null then
    update public.trades set note = nullif(left(btrim(p_note), 500), '') where id = p_trade_id;
  end if;

  if coalesce(cardinality(p_remove), 0) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object(
        'name', name, 'foil', foil, 'quantity', quantity, 'from_user_id', from_user_id,
        'scryfall_id', scryfall_id, 'image_url', image_url, 'price', price_eur_at_trade)), '[]'::jsonb)
      into v_removed
      from public.trade_items where trade_id = p_trade_id and id = any(p_remove);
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
    v_added := v_added || jsonb_build_object(
      'name', r->>'name', 'foil', coalesce((r->>'foil')::boolean, false), 'quantity', v_qty,
      'from_user_id', v_from, 'scryfall_id', r->>'scryfall_id', 'image_url', r->>'image_url', 'price', (r->>'price')::numeric);
    v_changed := v_changed + 1;
  end loop;

  if not exists (select 1 from public.trade_items where trade_id = p_trade_id) then
    raise exception 'Mindestens eine Karte muss im Trade bleiben';
  end if;

  if v_changed > 0 then
    -- Gegenangebot: jetzt muss die andere Seite zustimmen
    update public.trades
      set awaiting_id = v_other,
          rounds = rounds + 1,
          last_change = jsonb_build_object('by', v_user, 'at', now(), 'added', v_added, 'removed', v_removed)
      where id = p_trade_id;
    return v_other;
  end if;
  return null;
end;
$fn$;
revoke all on function public.edit_trade(uuid, text, text, uuid[], jsonb) from public, anon;
grant execute on function public.edit_trade(uuid, text, text, uuid[], jsonb) to authenticated;

-- my_trades: wie 056 (inkl. abgelehnter Karten und hidden_for), zusätzlich last_change und rounds
drop function if exists public.my_trades();
create function public.my_trades()
returns table (id uuid, status text, name text, note text, created_at timestamptz, resolved_at timestamptz, completed_at timestamptz,
  proposer_id uuid, partner_id uuid, awaiting_id uuid, proposer_email text, partner_email text, i_am_proposer boolean,
  items jsonb, declined_items jsonb, last_change jsonb, rounds int)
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
      ) order by ti.name) from public.trade_items ti where ti.trade_id = t.id), '[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object(
        'name', d.name, 'image_url', d.image_url, 'foil', d.foil, 'quantity', d.quantity,
        'price', d.price_eur_at_trade, 'from_user_id', d.from_user_id, 'scryfall_id', d.scryfall_id
      ) order by d.name) from public.trade_declined_items d where d.trade_id = t.id), '[]'::jsonb),
    t.last_change,
    t.rounds
  from public.trades t
  join auth.users pu on pu.id = t.proposer_id
  join auth.users au on au.id = t.partner_id
  where (t.proposer_id = auth.uid() or t.partner_id = auth.uid())
    and not (auth.uid() = any(t.hidden_for))
  order by t.created_at desc;
$fn$;
revoke all on function public.my_trades() from public, anon;
grant execute on function public.my_trades() to authenticated;
