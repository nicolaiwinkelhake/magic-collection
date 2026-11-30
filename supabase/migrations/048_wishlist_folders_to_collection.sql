-- ============================================================
-- Migration 048 – Ordner der Wunschliste in die Sammlung übernehmen
-- Kommt eine Karte in die Sammlung (Katalog, Scanner, Import, Trade, Deck –
-- neuer Eintrag oder höhere Menge) und steht dieselbe Karte (auch eine andere
-- Version, Vergleich über den Namen/die Vorderseite) in einem Ordner der
-- Wunschliste, landet der Sammlungseintrag automatisch in denselben Ordnern.
-- Ordner sind für Sammlung und Wunschliste dieselben (folder_entries).
-- ============================================================
create or replace function public.cards_copy_wishlist_folders()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.folder_entries (user_id, folder_id, card_id)
  select distinct new.user_id, fe.folder_id, new.id
  from public.wishlist w
  join public.folder_entries fe on fe.wishlist_id = w.id
  join public.folders f on f.id = fe.folder_id and f.user_id = new.user_id
  where w.user_id = new.user_id
    and lower(split_part(w.name, ' // ', 1)) = lower(split_part(new.name, ' // ', 1))
  on conflict (folder_id, card_id) do nothing;
  return new;
end;
$$;

drop trigger if exists cards_wishlist_folders_ins on public.cards;
create trigger cards_wishlist_folders_ins
  after insert on public.cards
  for each row execute function public.cards_copy_wishlist_folders();

drop trigger if exists cards_wishlist_folders_upd on public.cards;
create trigger cards_wishlist_folders_upd
  after update of quantity on public.cards
  for each row when (new.quantity > old.quantity)
  execute function public.cards_copy_wishlist_folders();
