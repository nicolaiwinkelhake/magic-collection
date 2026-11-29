-- ============================================================
-- Migration 044 – Einladungscodes für Freunde
-- Freunde werden per Einmal-Code (oder Link) verbunden statt über die
-- E-Mail-Suche. find_user_by_email findet nur noch bestehende Freunde –
-- damit verrät die App nicht mehr, ob eine E-Mail-Adresse registriert ist.
-- - friend_invites: Code, Einladender, gültig 14 Tage, einmal einlösbar
-- - create_friend_invite(): neuen Code erzeugen (höchstens 10 offene)
-- - redeem_friend_invite(code): einlösen → beide sind sofort befreundet
-- ============================================================
create table if not exists public.friend_invites (
  code text primary key,
  inviter_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_by uuid references auth.users(id) on delete set null,
  used_at timestamptz
);
create index if not exists friend_invites_inviter_idx on public.friend_invites (inviter_id);
alter table public.friend_invites enable row level security;
drop policy if exists "Eigene Einladungen sehen" on public.friend_invites;
create policy "Eigene Einladungen sehen" on public.friend_invites
  for select using (inviter_id = auth.uid());
drop policy if exists "Eigene offene Einladungen zurückziehen" on public.friend_invites;
create policy "Eigene offene Einladungen zurückziehen" on public.friend_invites
  for delete using (inviter_id = auth.uid() and used_by is null);

create or replace function public.create_friend_invite()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- ohne 0/O, 1/I
  v_code text;
begin
  if v_user is null then raise exception 'Nicht angemeldet'; end if;
  if (select count(*) from public.friend_invites
      where inviter_id = v_user and used_by is null and expires_at > now()) >= 10 then
    raise exception 'Du hast schon 10 offene Einladungen – zieh erst eine zurück';
  end if;
  loop
    select string_agg(substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1), '')
      into v_code from generate_series(1, 8);
    begin
      insert into public.friend_invites (code, inviter_id) values (v_code, v_user);
      return v_code;
    exception when unique_violation then
      -- sehr unwahrscheinlich: neuer Versuch
    end;
  end loop;
end;
$$;
revoke all on function public.create_friend_invite() from public, anon;
grant execute on function public.create_friend_invite() to authenticated;

create or replace function public.redeem_friend_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  inv public.friend_invites;
begin
  if v_user is null then raise exception 'Nicht angemeldet'; end if;
  select * into inv from public.friend_invites where code = v_code for update;
  if inv.code is null or inv.used_by is not null or inv.expires_at < now() then
    raise exception 'Der Code ist ungültig, abgelaufen oder schon benutzt';
  end if;
  if inv.inviter_id = v_user then
    raise exception 'Das ist dein eigener Code – schick ihn an deinen Freund';
  end if;

  update public.friend_invites set used_by = v_user, used_at = now() where code = v_code;

  -- Freundschaft in beiden Richtungen, sofort bestätigt
  insert into public.friendships (user_id, friend_id, status)
    values (inv.inviter_id, v_user, 'accepted'), (v_user, inv.inviter_id, 'accepted')
  on conflict (user_id, friend_id) do update set status = 'accepted';

  return inv.inviter_id;
end;
$$;
revoke all on function public.redeem_friend_invite(text) from public, anon;
grant execute on function public.redeem_friend_invite(text) to authenticated;

-- Nur noch bestehende Freunde per E-Mail finden (Trades, Leihen, Freigaben)
create or replace function public.find_user_by_email(search_email text)
returns table (id uuid)
language sql
security definer
set search_path = public
as $$
  select u.id from auth.users u
  where lower(u.email) = lower(trim(search_email))
    and exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and ((f.user_id = auth.uid() and f.friend_id = u.id) or (f.friend_id = auth.uid() and f.user_id = u.id))
    )
  limit 1;
$$;
revoke execute on function public.find_user_by_email(text) from public, anon;
grant execute on function public.find_user_by_email(text) to authenticated;
