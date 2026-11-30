-- ============================================================
-- Migration 050 – Abgelehnte Trade-Karten merken
-- Nimmt der Partner einen Trade nur teilweise an, wurden die nicht gewählten
-- Karten bisher gelöscht. Jetzt landen sie vorher in trade_declined_items,
-- damit die Wunschliste „abgelehnt von …“ anzeigen kann (ganz abgelehnte
-- Trades erkennt sie am Status 'declined'). accept_trade sonst unverändert (041).
-- ============================================================
create table if not exists public.trade_declined_items (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid not null references public.trades(id) on delete cascade,
  name text not null,
  scryfall_id uuid,
  from_user_id uuid not null references auth.users(id) on delete cascade,
  quantity integer not null default 1,
  created_at timestamptz not null default now()
);
create index if not exists trade_declined_items_trade_idx on public.trade_declined_items (trade_id);
alter table public.trade_declined_items enable row level security;
drop policy if exists "Beteiligte sehen abgelehnte Trade-Karten" on public.trade_declined_items;
create policy "Beteiligte sehen abgelehnte Trade-Karten" on public.trade_declined_items
  for select using (exists (
    select 1 from public.trades t
    where t.id = trade_id and (t.proposer_id = auth.uid() or t.partner_id = auth.uid())
  ));

create or replace function public.accept_trade(p_trade_id uuid, p_item_ids uuid[] default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.trades;
  it public.trade_items;
  giver public.cards;
  src public.cards;
  receiver uuid;
  owned int;
  remaining int;
  take int;
begin
  select * into t from public.trades where id = p_trade_id;
  if t.id is null then raise exception 'Trade nicht gefunden'; end if;
  if t.partner_id <> auth.uid() then
    raise exception 'Nur der Handelspartner kann den Trade annehmen';
  end if;
  if t.status <> 'pending' then
    raise exception 'Dieser Trade ist nicht mehr offen';
  end if;

  -- Teilweise annehmen: nicht gewählte Karten fallen heraus – vorher als
  -- „abgelehnt“ merken (Wunschliste zeigt das an)
  if p_item_ids is not null then
    insert into public.trade_declined_items (trade_id, name, scryfall_id, from_user_id, quantity)
      select trade_id, name, scryfall_id, from_user_id, quantity
      from public.trade_items where trade_id = p_trade_id and not (id = any(p_item_ids));
    delete from public.trade_items where trade_id = p_trade_id and not (id = any(p_item_ids));
    if not exists (select 1 from public.trade_items where trade_id = p_trade_id) then
      raise exception 'Mindestens eine Karte auswählen';
    end if;
  end if;

  for it in select * from public.trade_items where trade_id = p_trade_id loop
    select coalesce(sum(quantity), 0) into owned
      from public.cards
      where user_id = it.from_user_id
        and scryfall_id = it.scryfall_id
        and foil = it.foil;
    if owned < it.quantity then
      raise exception 'Nicht genügend Exemplare von "%" im Bestand', it.name;
    end if;
  end loop;

  for it in select * from public.trade_items where trade_id = p_trade_id loop
    receiver := case when it.from_user_id = t.proposer_id
                     then t.partner_id else t.proposer_id end;

    select * into giver
      from public.cards
      where user_id = it.from_user_id
        and scryfall_id = it.scryfall_id
        and foil = it.foil
      limit 1;

    remaining := it.quantity;
    for src in
      select * from public.cards
        where user_id = it.from_user_id
          and scryfall_id = it.scryfall_id
          and foil = it.foil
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
        where user_id = receiver
          and scryfall_id = it.scryfall_id
          and foil = it.foil
          and language = src.language;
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

  update public.trades
    set status = 'accepted', resolved_at = now()
    where id = p_trade_id;
end;
$$;
revoke all on function public.accept_trade(uuid, uuid[]) from public, anon;
grant execute on function public.accept_trade(uuid, uuid[]) to authenticated;
