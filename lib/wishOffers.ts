// „Meine Wünsche“ auf der Trades-Seite (rein, getestet): Wer von meinen
// Freunden hat eine Karte meiner Wunschliste – und wie leicht bekomme ich sie?
// Je Wunsch und Freund ein Angebot mit verständlichem Status:
//   trade – zum Tausch markiert (und nicht komplett verbaut)
//   free  – frei in der Sammlung (in keinem Deck)
//   deck  – liegt in Deck X
//   side  – nur im Side Deck X
import { cardKey } from "@/lib/wishlistMatch";
import type { DeckUse } from "@/lib/deckUsage";
import type { BasketCard } from "@/lib/tradeBasket";

export type OfferStatus = "trade" | "free" | "deck" | "side";

/** Sammlungseintrag eines Freundes samt Deck-Belegung dieses Eintrags */
export type FriendCopy = BasketCard & {
  scryfall_id?: string | null;
  for_trade?: boolean | null;
  uses?: DeckUse[];
};

export type Friend = { id: string; name: string };

export type WishOffer = {
  friend: Friend;
  status: OfferStatus;
  /** z. B. „zum Tausch markiert“, „liegt in Deck Atraxa“ */
  label: string;
  /** Exemplar, das in den Entwurf kommt */
  card: BasketCard;
};

export type Wish = { key: string; name: string; image_url: string | null; price_eur: number | null; scryfall_id: string | null };
export type WishRow = Wish & { offers: WishOffer[] };

export type WishFilter = { onlyTrade: boolean; decks: boolean; side: boolean };

const RANK: Record<OfferStatus, number> = { trade: 0, free: 1, deck: 2, side: 3 };
const price = (c: BasketCard) => (c.foil ? c.price_eur_foil ?? c.price_eur : c.price_eur ?? c.price_eur_foil) ?? Infinity;
const inDecks = (c: FriendCopy) => (c.uses ?? []).reduce((s, u) => s + u.count, 0);
const freeCopies = (c: FriendCopy) => Math.max(1, c.quantity) - inDecks(c);
const deckNames = (uses: DeckUse[]) => Array.from(new Set(uses.map((u) => u.deckName)));
const list = (names: string[]) => (names.length > 2 ? `${names.slice(0, 2).join(", ")} +${names.length - 2}` : names.join(", "));

/** Status eines Exemplars */
export function copyStatus(c: FriendCopy): OfferStatus {
  if (freeCopies(c) > 0) return c.for_trade ? "trade" : "free";
  return (c.uses ?? []).some((u) => !u.side) ? "deck" : "side";
}

/** Bestes Angebot eines Freundes für eine Karte (aus allen seinen Exemplaren). */
export function bestOffer(friend: Friend, copies: FriendCopy[]): WishOffer | null {
  const ranked = copies
    .filter((c) => c.quantity > 0)
    .map((c) => ({ c, s: copyStatus(c) }))
    .sort((a, b) => RANK[a.s] - RANK[b.s] || Number(a.c.foil) - Number(b.c.foil) || price(a.c) - price(b.c) || a.c.id.localeCompare(b.c.id));
  const top = ranked[0];
  if (!top) return null;
  const { s } = top;
  let label = "zum Tausch markiert";
  if (s === "free") label = "frei in der Sammlung";
  if (s === "deck") label = `liegt in Deck ${list(deckNames(ranked.flatMap((r) => (r.c.uses ?? []).filter((u) => !u.side))))}`;
  if (s === "side") label = `im Side Deck ${list(deckNames(ranked.flatMap((r) => (r.c.uses ?? []).filter((u) => u.side))))}`;
  const { uses: _u, for_trade: _f, scryfall_id: _s, ...card } = top.c;
  return { friend, status: s, label, card };
}

/**
 * Wunschliste × Sammlungen der Freunde. Doppelte Wünsche (mehrere Drucke)
 * zählen einmal; Vergleich über die Vorderseite, Groß-/Kleinschreibung egal.
 */
export function wishOffers(wishes: Omit<Wish, "key">[], friends: Array<{ friend: Friend; copies: FriendCopy[] }>): WishRow[] {
  const rows = new Map<string, WishRow>();
  for (const w of wishes) {
    const key = cardKey(w.name);
    if (!rows.has(key)) rows.set(key, { ...w, key, offers: [] });
  }
  for (const { friend, copies } of friends) {
    const byKey = new Map<string, FriendCopy[]>();
    for (const c of copies) {
      const k = cardKey(c.name);
      if (!rows.has(k)) continue;
      (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(c);
    }
    for (const [k, cs] of byKey) {
      const o = bestOffer(friend, cs);
      if (o) rows.get(k)!.offers.push(o);
    }
  }
  for (const r of rows.values()) r.offers.sort((a, b) => RANK[a.status] - RANK[b.status] || a.friend.name.localeCompare(b.friend.name, "de"));
  return Array.from(rows.values());
}

export function offerVisible(o: WishOffer, f: WishFilter): boolean {
  if (f.onlyTrade && o.status !== "trade") return false;
  if (o.status === "deck") return f.decks;
  if (o.status === "side") return f.side;
  return true;
}

/** Sichtbare Zeilen: nur Wünsche mit mindestens einem sichtbaren Angebot; beste zuerst. */
export function visibleRows(rows: WishRow[], f: WishFilter): WishRow[] {
  return rows
    .map((r) => ({ ...r, offers: r.offers.filter((o) => offerVisible(o, f)) }))
    .filter((r) => r.offers.length)
    .sort((a, b) => RANK[a.offers[0].status] - RANK[b.offers[0].status] || a.name.localeCompare(b.name, "de"));
}
