-- ============================================================
-- Migration 066 – Termine (Treffen im Freundeskreis)
-- events: Termin mit Titel, Beginn, Ort, Notiz; angelegt von einem Nutzer.
-- event_participants: wer dabei ist (selbst zugesagt oder hinzugefügt).
-- Sichtbar für Ersteller, Teilnehmer und alle Freunde des Erstellers.
-- Alles Schreibende läuft über security-definer-Funktionen mit Prüfungen.
-- Keine E-Mail-Adressen von Nicht-Freunden: Teilnehmer erscheinen mit
-- E-Mail nur, weil sie zum Freundeskreis des Erstellers gehören.
-- ============================================================

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 120),
  starts_at timestamptz not null,
  location text,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists events_starts_idx on public.events (starts_at);

create table if not exists public.event_participants (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index if not exists event_participants_user_idx on public.event_participants (user_id);

alter table public.events enable row level security;
alter table public.event_participants enable row level security;
-- Bewusst keine Policies: Lesen und Schreiben nur über die Funktionen unten.

-- Darf der aktuelle Nutzer den Termin sehen? (Ersteller, Teilnehmer, Freund des Erstellers)
create or replace function public.can_see_event(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.events e
     where e.id = p_event
       and auth.uid() is not null
       and (
         e.created_by = auth.uid()
         or exists (select 1 from public.event_participants p where p.event_id = e.id and p.user_id = auth.uid())
         or exists (
           select 1 from public.friendships f
            where f.status = 'accepted'
              and ((f.user_id = auth.uid() and f.friend_id = e.created_by)
                or (f.friend_id = auth.uid() and f.user_id = e.created_by))
         )
       )
  );
$$;
revoke all on function public.can_see_event(uuid) from public, anon;
grant execute on function public.can_see_event(uuid) to authenticated;

-- Alle sichtbaren Termine mit Teilnehmern
create or replace function public.my_events()
returns table (id uuid, title text, starts_at timestamptz, location text, note text, created_by uuid,
  creator_email text, created_at timestamptz, participants jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select e.id, e.title, e.starts_at, e.location, e.note, e.created_by, cu.email, e.created_at,
    coalesce((select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'email', u.email, 'added_by', p.added_by)
                order by p.created_at)
                from public.event_participants p join auth.users u on u.id = p.user_id
               where p.event_id = e.id), '[]'::jsonb)
    from public.events e
    join auth.users cu on cu.id = e.created_by
   where public.can_see_event(e.id)
   order by e.starts_at;
$$;
revoke all on function public.my_events() from public, anon;
grant execute on function public.my_events() to authenticated;

-- Hinzufügbar sind nur man selbst und bestätigte Freunde des Hinzufügenden
create or replace function public.event_addable(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user = auth.uid() or exists (
    select 1 from public.friendships f
     where f.status = 'accepted'
       and ((f.user_id = auth.uid() and f.friend_id = p_user)
         or (f.friend_id = auth.uid() and f.user_id = p_user))
  );
$$;
revoke all on function public.event_addable(uuid) from public, anon;

create or replace function public.create_event(
  p_title text, p_starts_at timestamptz, p_location text default null, p_note text default null,
  p_participants uuid[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_user uuid := auth.uid();
  v_p uuid;
begin
  if v_user is null then raise exception 'Nicht angemeldet'; end if;
  insert into public.events (created_by, title, starts_at, location, note)
  values (v_user, trim(p_title), p_starts_at, nullif(trim(p_location), ''), nullif(trim(p_note), ''))
  returning id into v_id;
  insert into public.event_participants (event_id, user_id, added_by) values (v_id, v_user, v_user);
  foreach v_p in array coalesce(p_participants, '{}') loop
    if public.event_addable(v_p) then
      insert into public.event_participants (event_id, user_id, added_by)
      values (v_id, v_p, v_user) on conflict do nothing;
    end if;
  end loop;
  return v_id;
end;
$$;
revoke all on function public.create_event(text, timestamptz, text, text, uuid[]) from public, anon;
grant execute on function public.create_event(text, timestamptz, text, text, uuid[]) to authenticated;

-- Nur der Ersteller ändert Titel/Zeit/Ort/Notiz
create or replace function public.update_event(
  p_event uuid, p_title text, p_starts_at timestamptz, p_location text default null, p_note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.events
     set title = trim(p_title), starts_at = p_starts_at,
         location = nullif(trim(p_location), ''), note = nullif(trim(p_note), '')
   where id = p_event and created_by = auth.uid();
  if not found then raise exception 'Nur wer den Termin erstellt hat, kann ihn ändern'; end if;
end;
$$;
revoke all on function public.update_event(uuid, text, timestamptz, text, text) from public, anon;
grant execute on function public.update_event(uuid, text, timestamptz, text, text) to authenticated;

create or replace function public.delete_event(p_event uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.events where id = p_event and created_by = auth.uid();
  if not found then raise exception 'Nur wer den Termin erstellt hat, kann ihn löschen'; end if;
end;
$$;
revoke all on function public.delete_event(uuid) from public, anon;
grant execute on function public.delete_event(uuid) to authenticated;

-- Teilnehmer hinzufügen (sich selbst = zusagen, oder eigene Freunde)
create or replace function public.add_event_participants(p_event uuid, p_users uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p uuid;
begin
  if not public.can_see_event(p_event) then raise exception 'Termin nicht gefunden'; end if;
  foreach v_p in array coalesce(p_users, '{}') loop
    if not public.event_addable(v_p) then
      raise exception 'Nur dich selbst und deine Freunde kannst du hinzufügen';
    end if;
    insert into public.event_participants (event_id, user_id, added_by)
    values (p_event, v_p, auth.uid()) on conflict do nothing;
  end loop;
end;
$$;
revoke all on function public.add_event_participants(uuid, uuid[]) from public, anon;
grant execute on function public.add_event_participants(uuid, uuid[]) to authenticated;

-- Teilnehmer entfernen: sich selbst (absagen), oder als Ersteller bzw. wer ihn hinzugefügt hat
create or replace function public.remove_event_participant(p_event uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.event_participants p
   where p.event_id = p_event and p.user_id = p_user
     and (p_user = auth.uid()
          or p.added_by = auth.uid()
          or exists (select 1 from public.events e where e.id = p_event and e.created_by = auth.uid()));
  if not found then raise exception 'Diesen Teilnehmer kannst du nicht entfernen'; end if;
end;
$$;
revoke all on function public.remove_event_participant(uuid, uuid) from public, anon;
grant execute on function public.remove_event_participant(uuid, uuid) to authenticated;

-- Vorbereitung: vereinbarte Trades (Status accepted) zwischen zwei Teilnehmern.
-- Nur für Teilnehmer des Termins; Positionen wie in my_trades.
create or replace function public.event_trades(p_event uuid)
returns table (id uuid, name text, proposer_id uuid, partner_id uuid, proposer_email text, partner_email text,
  items jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select t.id, t.name, t.proposer_id, t.partner_id, pu.email, au.email,
    coalesce((select jsonb_agg(jsonb_build_object(
        'id', ti.id, 'name', ti.name, 'image_url', ti.image_url, 'foil', ti.foil, 'quantity', ti.quantity,
        'price', ti.price_eur_at_trade, 'from_user_id', ti.from_user_id, 'scryfall_id', ti.scryfall_id
      ) order by ti.name) from public.trade_items ti where ti.trade_id = t.id), '[]'::jsonb)
    from public.trades t
    join auth.users pu on pu.id = t.proposer_id
    join auth.users au on au.id = t.partner_id
   where t.status = 'accepted'
     and exists (select 1 from public.event_participants me where me.event_id = p_event and me.user_id = auth.uid())
     and exists (select 1 from public.event_participants a where a.event_id = p_event and a.user_id = t.proposer_id)
     and exists (select 1 from public.event_participants b where b.event_id = p_event and b.user_id = t.partner_id)
   order by t.created_at;
$$;
revoke all on function public.event_trades(uuid) from public, anon;
grant execute on function public.event_trades(uuid) to authenticated;
