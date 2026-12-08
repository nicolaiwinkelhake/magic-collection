import { describe, expect, it } from "vitest";
import { copiesInDecks, deckUsage } from "@/lib/deckUsage";

const decks = [
  { id: "b", name: "Bant" },
  { id: "a", name: "Atraxa" },
];

describe("deckUsage", () => {
  it("ordnet jede Deckkarte genau einem Sammlungseintrag zu – bevorzugt denselben Druck", () => {
    const cards = [
      { id: "c21", name: "Sol Ring", scryfall_id: "s-c21", foil: false, quantity: 1 },
      { id: "cmr", name: "Sol Ring", scryfall_id: "s-cmr", foil: false, quantity: 1 },
      { id: "ltr", name: "Sol Ring", scryfall_id: "s-ltr", foil: true, quantity: 1 },
    ];
    const uses = deckUsage(
      [
        { deck_id: "a", name: "Sol Ring", scryfall_id: "s-cmr", foil: false },
        { deck_id: "b", name: "Sol Ring", scryfall_id: null },
      ],
      decks,
      cards,
    );
    expect(uses["cmr"]).toEqual([{ deckId: "a", deckName: "Atraxa", count: 1 }]);
    // ohne Druck: irgendein freier Eintrag – aber nur einer
    const others = ["c21", "ltr"].filter((id) => uses[id]);
    expect(others).toHaveLength(1);
    expect(uses[others[0]]).toEqual([{ deckId: "b", deckName: "Bant", count: 1 }]);
  });

  it("Standardländer bekommen kein Deck-Abzeichen", () => {
    const uses = deckUsage(
      [
        { deck_id: "a", name: "Forest" },
        { deck_id: "a", name: "Snow-Covered Island" },
      ],
      decks,
      [
        { id: "f", name: "Forest", quantity: 20 },
        { id: "i", name: "Snow-Covered Island", quantity: 4 },
      ],
    );
    expect(uses).toEqual({});
  });

  it("verteilt auf mehrere Einträge und zeigt Überbelegung", () => {
    const cards = [{ id: "x", name: "Arcane Signet", scryfall_id: "s1", quantity: 1 }];
    const uses = deckUsage(
      [
        { deck_id: "a", name: "Arcane Signet", scryfall_id: "s1" },
        { deck_id: "b", name: "Arcane Signet", scryfall_id: "s2" },
        { deck_id: "b", name: "Nicht da" },
      ],
      decks,
      cards,
    );
    expect(copiesInDecks(uses["x"])).toBe(2); // 1 Exemplar, 2 Decks → Hinweis in der App
    expect(Object.keys(uses)).toEqual(["x"]);
  });
});

describe("Side Decks und Testdecks", () => {
  it("unterscheidet Deck, Side Deck und Testdeck und beschriftet sie", async () => {
    const { fromUsageRows, deckUseLabel } = await import("@/lib/deckUsage");
    const rows = [
      { deck_id: "a", deck_name: "Atraxa", is_test: false, side: false, name: "Sol Ring", scryfall_id: "s1", foil: false },
      { deck_id: "a", deck_name: "Atraxa", is_test: false, side: true, name: "Swords to Plowshares", scryfall_id: null, foil: null },
      { deck_id: "t", deck_name: "Krenko", is_test: true, side: false, name: "Goblin Guide", scryfall_id: null, foil: null },
    ];
    const u = fromUsageRows(rows);
    const cards = [
      { id: "1", name: "Sol Ring", scryfall_id: "s1", quantity: 1 },
      { id: "2", name: "Swords to Plowshares", quantity: 1 },
      { id: "3", name: "Goblin Guide", quantity: 2 },
    ];
    const uses = deckUsage(u.deckCards, u.decks, cards);
    expect(uses["1"]).toEqual([{ deckId: "a", deckName: "Atraxa", count: 1 }]);
    expect(uses["2"]).toEqual([{ deckId: "a", deckName: "Atraxa", count: 1, side: true }]);
    expect(uses["3"]).toEqual([{ deckId: "t", deckName: "Krenko", count: 1, test: true }]);
    expect(deckUseLabel(uses["1"][0])).toBe("Atraxa");
    expect(deckUseLabel(uses["2"][0])).toBe("Side Deck Atraxa");
    expect(deckUseLabel(uses["3"][0])).toBe("Test Deck Krenko");
    expect(deckUseLabel({ deckId: "t", deckName: "Krenko", count: 1, test: true, side: true })).toBe("Test Deck Krenko (Side)");
  });

  it("Deck und Side Deck desselben Decks erscheinen getrennt, normale Decks zuerst", () => {
    const uses = deckUsage(
      [
        { deck_id: "t", name: "Sol Ring" },
        { deck_id: "a", name: "Sol Ring", side: true },
        { deck_id: "a", name: "Sol Ring" },
      ],
      [
        { id: "a", name: "Atraxa" },
        { id: "t", name: "Test", is_test: true },
      ],
      [{ id: "1", name: "Sol Ring", quantity: 3 }],
    );
    expect(uses["1"].map((x) => [x.deckId, !!x.side, !!x.test])).toEqual([
      ["a", false, false],
      ["a", true, false],
      ["t", false, true],
    ]);
  });
});

describe("usesByName", () => {
  it("fasst nach Kartenname zusammen, trennt Side Deck und kennzeichnet Testdecks", async () => {
    const { usesByName } = await import("@/lib/deckUsage");
    const rows = [
      { deck_id: "a", deck_name: "Atraxa", is_test: false, side: false, name: "Sol Ring", scryfall_id: "x", foil: false },
      { deck_id: "a", deck_name: "Atraxa", is_test: false, side: true, name: "Sol Ring", scryfall_id: null, foil: null },
      { deck_id: "t", deck_name: "Krenko", is_test: true, side: false, name: "Sol Ring", scryfall_id: null, foil: null },
      { deck_id: "t", deck_name: "Krenko", is_test: true, side: false, name: "Delver of Secrets // Insectile Aberration", scryfall_id: null, foil: null },
      { deck_id: "t", deck_name: "Krenko", is_test: true, side: false, name: "Mountain", scryfall_id: null, foil: null },
    ];
    const all = usesByName(rows);
    expect(all["sol ring"].map((u) => [u.deckId, !!u.side, !!u.test])).toEqual([
      ["a", false, false],
      ["a", true, false],
      ["t", false, true],
    ]);
    expect(all["delver of secrets"][0].test).toBe(true);
    expect(all["mountain"]).toBeUndefined();
    expect(Object.keys(usesByName(rows, ["Sol Ring"]))).toEqual(["sol ring"]);
  });
});
