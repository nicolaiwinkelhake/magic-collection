-- ============================================================
-- Migration 067 – Runden je Termin
-- event_rounds: eine gespielte Runde (Beginn, Dauer in Minuten – leer = läuft
-- noch –, optional Notiz).
-- event_round_players: wer mit welchem Deck gespielt hat und Platzierung
-- (1 = gewonnen; gleiche Plätze erlaubt, leer = keine Angabe). deck_id zeigt auf
-- ein eigenes Deck des Spielers; Name/Commander/Bild werden kopiert, damit die
-- Runde auch nach Löschen oder Umbenennen des Decks lesbar bleibt. Ohne Deck
-- aus der App: freier Name.
-- Lesen und Schreiben nur für Teilnehmer des Termins, über Funktionen.
-- ============================================================

create table if not exists public.event_rounds (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  started_at timestamptz not null default now(),
  duration_min int check (duration_min is null or duration_min between 1 and 1440),
  note text,
  created_at timestamptz not null default now()
);
create index if not exists event_rounds_event_idx on public.event_rounds (event_id, started_at);

create table if not exists public.event_round_players (
  round_id uuid not null references public.event_rounds(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  deck_id uuid references public.decks(id) on delete set null,
  deck_name text,
  commander_name text,
  commander_image_url text,
  seat int not null default 0,
  placement int check (placement is null or placement between 1 and 20),
  primary key (round_id, user_id)
);

alter table public.event_rounds enable row level security;
alter table public.event_round_players enable row level security;
-- Keine Policies: nur über die Funktionen unten.

create or replace function public.is_event_participant(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.event_participants p where p.event_id = p_event and p.user_id = auth.uid());
$$;
revoke all on function public.is_event_participant(uuid) from public, anon;

-- Decks aller Teilnehmer (ohne Testdecks) – zur Auswahl beim Erfassen einer Runde
create or replace function public.event_participant_decks(p_event uuid)
returns table (id uuid, user_id uuid, name text, commander_name text, commander_image_url text)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, d.user_id, d.name, d.commander_name, d.commander_image_url
    from public.decks d
    join public.event_participants p on p.event_id = p_event and p.user_id = d.user_id
   where public.is_event_participant(p_event)
     and coalesce(d.is_test, false) = false
   order by d.name;
$$;
revoke all on function public.event_participant_decks(uuid) from public, anon;
grant execute on function public.event_participant_decks(uuid) to authenticated;

create or replace function public.event_rounds_list(p_event uuid)
returns table (id uuid, started_at timestamptz, duration_min int, note text, created_by uuid, players jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select r.id, r.started_at, r.duration_min, r.note, r.created_by,
    coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', rp.user_id, 'deck_id', rp.deck_id, 'deck_name', rp.deck_name,
        'commander_name', rp.commander_name, 'commander_image_url', rp.commander_image_url, 'placement', rp.placement
      ) order by rp.seat) from public.event_round_players rp where rp.round_id = r.id), '[]'::jsonb)
    from public.event_rounds r
   where r.event_id = p_event and public.is_event_participant(p_event)
   order by r.started_at;
$$;
revoke all on function public.event_rounds_list(uuid) from public, anon;
grant execute on function public.event_rounds_list(uuid) to authenticated;

-- Runde anlegen (p_round null) oder ändern. p_players: [{user_id, deck_id?, deck_name?, placement?}]
create or replace function public.save_event_round(
  p_event uuid,
  p_round uuid,
  p_started_at timestamptz,
  p_duration_min int,
  p_note text,
  p_players jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := p_round;
  r jsonb;
  v_user uuid;
  v_deck public.decks;
  v_seat int := 0;
begin
  if not public.is_event_participant(p_event) then
    raise exception 'Nur Teilnehmer des Termins können Runden erfassen';
  end if;
  if jsonb_array_length(coalesce(p_players, '[]'::jsonb)) < 1 then
    raise exception 'Mindestens ein Spieler';
  end if;

  if v_id is null then
    insert into public.event_rounds (event_id, created_by, started_at, duration_min, note)
    values (p_event, auth.uid(), coalesce(p_started_at, now()), p_duration_min, nullif(trim(p_note), ''))
    returning id into v_id;
  else
    update public.event_rounds
       set started_at = coalesce(p_started_at, started_at), duration_min = p_duration_min,
           note = nullif(trim(p_note), '')
     where id = v_id and event_id = p_event;
    if not found then raise exception 'Runde nicht gefunden'; end if;
    delete from public.event_round_players where round_id = v_id;
  end if;

  for r in select * from jsonb_array_elements(p_players) loop
    v_user := (r->>'user_id')::uuid;
    if not exists (select 1 from public.event_participants p where p.event_id = p_event and p.user_id = v_user) then
      raise exception 'Spieler ist kein Teilnehmer des Termins';
    end if;
    v_deck := null;
    if nullif(r->>'deck_id', '') is not null then
      select * into v_deck from public.decks d where d.id = (r->>'deck_id')::uuid and d.user_id = v_user;
      if v_deck.id is null then raise exception 'Deck gehört nicht zum Spieler'; end if;
    end if;
    insert into public.event_round_players (round_id, user_id, deck_id, deck_name, commander_name, commander_image_url, seat, placement)
    values (v_id, v_user, v_deck.id,
            coalesce(v_deck.name, nullif(trim(r->>'deck_name'), '')),
            v_deck.commander_name, v_deck.commander_image_url, v_seat,
            nullif(r->>'placement', '')::int)
    on conflict (round_id, user_id) do nothing;
    v_seat := v_seat + 1;
  end loop;
  return v_id;
end;
$$;
revoke all on function public.save_event_round(uuid, uuid, timestamptz, int, text, jsonb) from public, anon;
grant execute on function public.save_event_round(uuid, uuid, timestamptz, int, text, jsonb) to authenticated;

-- Laufende Runde beenden: Dauer = jetzt − Beginn (mindestens 1 Minute)
create or replace function public.finish_event_round(p_round uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_min int;
begin
  update public.event_rounds r
     set duration_min = least(1440, greatest(1, round(extract(epoch from (now() - r.started_at)) / 60)::int))
   where r.id = p_round and public.is_event_participant(r.event_id)
  returning duration_min into v_min;
  if v_min is null then raise exception 'Runde nicht gefunden'; end if;
  return v_min;
end;
$$;
revoke all on function public.finish_event_round(uuid) from public, anon;
grant execute on function public.finish_event_round(uuid) to authenticated;

create or replace function public.delete_event_round(p_round uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.event_rounds r where r.id = p_round and public.is_event_participant(r.event_id);
  if not found then raise exception 'Runde nicht gefunden'; end if;
end;
$$;
revoke all on function public.delete_event_round(uuid) from public, anon;
grant execute on function public.delete_event_round(uuid) to authenticated;
