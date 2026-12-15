"use client";

// Daten für Smart Match laden: eigene Sammlung + Wunschliste einmal, je
// Freund dessen Wunschliste (friend_wishlist, Migration 065) und – falls
// freigegeben – dessen Sammlung samt Deck-Belegung.
import { createClient } from "@/lib/supabase/client";
import { selectAll } from "@/lib/supabase/selectAll";
import { copiesInDecks, deckUsage, fromUsageRows, loadDeckUsageRows } from "@/lib/deckUsage";
import { rankFriends, smartMatch, type MatchSuggestion, type MatchWish } from "@/lib/smartMatch";
import type { PickableCard } from "@/components/TradeCardPicker";

const COLS = "id, scryfall_id, name, name_de, image_url, foil, quantity, price_eur, price_eur_foil, set_code, for_trade";

export type FriendMatch = {
  friend: { id: string; name: string };
  /** Sammlung für dich freigegeben? Sonst weiß man nicht, was er hat. */
  shared: boolean;
  suggestion: MatchSuggestion<PickableCard>;
};

type Sb = ReturnType<typeof createClient>;

async function withDecks(sb: Sb, ownerId: string, cards: PickableCard[]): Promise<PickableCard[]> {
  const u = fromUsageRows(await loadDeckUsageRows(sb, ownerId));
  const uses = deckUsage(u.deckCards, u.decks, cards);
  return cards.map((c) => ({ ...c, inDecks: copiesInDecks(uses[c.id]) }));
}

export async function loadSmartMatches(me: string, friends: Array<{ id: string; name: string }>): Promise<FriendMatch[]> {
  const sb = createClient();
  const [mineRaw, myWishes, shares] = await Promise.all([
    selectAll<PickableCard>(() => sb.from("cards").select(COLS).eq("user_id", me).order("name").order("id")),
    selectAll<MatchWish>(() => sb.from("wishlist").select("name, scryfall_id").eq("user_id", me).order("id")),
    sb.from("collection_shares").select("owner_id").eq("viewer_id", me),
  ]);
  const mine = await withDecks(sb, me, mineRaw);
  const sharedWithMe = new Set((shares.data ?? []).map((s: { owner_id: string }) => s.owner_id));

  const rows = await Promise.all(
    friends.map(async (friend): Promise<FriendMatch> => {
      const shared = sharedWithMe.has(friend.id);
      const [theirWishes, theirsRaw] = await Promise.all([
        selectAll<MatchWish>(() => sb.rpc("friend_wishlist", { p_friend: friend.id }).order("id")),
        shared ? selectAll<PickableCard>(() => sb.rpc("shared_collection", { p_owner: friend.id }).order("name").order("id")) : Promise.resolve([] as PickableCard[]),
      ]);
      const theirs = theirsRaw.length ? await withDecks(sb, friend.id, theirsRaw) : [];
      return { friend, shared, suggestion: smartMatch({ friendName: friend.name, mine, theirs, myWishes, theirWishes }) };
    }),
  );
  return rankFriends(rows);
}
