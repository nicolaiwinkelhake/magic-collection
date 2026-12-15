-- ============================================================
-- Migration 065 – Wunschliste eines Freundes lesen (Smart Match)
-- friend_wishlist(p_friend): Wunschliste eines bestätigten Freundes
-- (Freundschaft „accepted“ in einer der beiden Richtungen) bzw. die eigene.
-- Nur Kartendaten, keine Nutzerdaten (keine E-Mail-Adressen).
-- ============================================================
create or replace function public.friend_wishlist(p_friend uuid)
returns table (id uuid, name text, scryfall_id uuid, image_url text, price_eur numeric)
language sql
stable
security definer
set search_path to 'public'
as $$
  select w.id, w.name, w.scryfall_id, w.image_url, w.price_eur
    from public.wishlist w
   where w.user_id = p_friend
     and auth.uid() is not null
     and (
       p_friend = auth.uid()
       or exists (
         select 1 from public.friendships f
          where f.status = 'accepted'
            and ((f.user_id = auth.uid() and f.friend_id = p_friend)
              or (f.friend_id = auth.uid() and f.user_id = p_friend))
       )
     );
$$;
revoke all on function public.friend_wishlist(uuid) from public, anon;
grant execute on function public.friend_wishlist(uuid) to authenticated;
