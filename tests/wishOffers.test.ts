import { describe, expect, it } from "vitest";
import { bestOffer, visibleRows, wishOffers, type FriendCopy } from "@/lib/wishOffers";

const copy = (id: string, o: Partial<FriendCopy> = {}): FriendCopy => ({
  id,
  name: "Sol Ring",
  image_url: null,
  foil: false,
  quantity: 1,
  price_eur: 1,
  price_eur_foil: null,
  ...o,
});
const anna = { id: "a", name: "anna" };
const ben = { id: "b", name: "ben" };

describe("wishOffers", () => {
  it("Tauschkarte vor freiem Exemplar, Deck nur wenn alles verbaut", () => {
    expect(bestOffer(anna, [copy("1"), copy("2", { for_trade: true })])).toMatchObject({ status: "trade", label: "zum Tausch markiert", card: { id: "2" } });
    expect(bestOffer(anna, [copy("1")])).toMatchObject({ status: "free", label: "frei in der Sammlung" });
    expect(bestOffer(anna, [copy("1", { for_trade: true, uses: [{ deckId: "d", deckName: "Atraxa", count: 1 }] })])).toMatchObject({
      status: "deck",
      label: "liegt in Deck Atraxa",
    });
    expect(bestOffer(anna, [copy("1", { uses: [{ deckId: "d", deckName: "Atraxa", count: 1, side: true }] })])).toMatchObject({
      status: "side",
      label: "im Side Deck Atraxa",
    });
    // 2 Exemplare, 1 verbaut → noch frei
    expect(bestOffer(anna, [copy("1", { quantity: 2, uses: [{ deckId: "d", deckName: "X", count: 1 }] })])?.status).toBe("free");
  });

  it("ordnet Kopien über die Vorderseite zu und entfernt Zusatzfelder aus der Korbkarte", () => {
    const rows = wishOffers(
      [
        { name: "Delver of Secrets // Insectile Aberration", image_url: null, price_eur: 1, scryfall_id: null },
        { name: "Delver of Secrets", image_url: null, price_eur: 1, scryfall_id: null },
        { name: "Sol Ring", image_url: null, price_eur: 1, scryfall_id: null },
      ],
      [
        { friend: ben, copies: [copy("x", { name: "Delver of Secrets // Insectile Aberration" })] },
        { friend: anna, copies: [copy("y", { name: "delver of secrets", for_trade: true })] },
      ],
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].offers.map((o) => o.friend.name)).toEqual(["anna", "ben"]);
    expect(rows[0].offers[0].card).not.toHaveProperty("for_trade");
    expect(rows[1].offers).toEqual([]);
  });

  it("filtert nach Tauschkarten, Decks und Side Decks", () => {
    const rows = wishOffers(
      [{ name: "Sol Ring", image_url: null, price_eur: 1, scryfall_id: null }],
      [
        { friend: anna, copies: [copy("1", { uses: [{ deckId: "d", deckName: "X", count: 1 }] })] },
        { friend: ben, copies: [copy("2", { uses: [{ deckId: "d", deckName: "Y", count: 1, side: true }] })] },
      ],
    );
    expect(visibleRows(rows, { onlyTrade: false, decks: false, side: false })).toEqual([]);
    expect(visibleRows(rows, { onlyTrade: false, decks: true, side: false })[0].offers.map((o) => o.friend.id)).toEqual(["a"]);
    expect(visibleRows(rows, { onlyTrade: false, decks: true, side: true })[0].offers).toHaveLength(2);
    expect(visibleRows(rows, { onlyTrade: true, decks: true, side: true })).toEqual([]);
  });
});
