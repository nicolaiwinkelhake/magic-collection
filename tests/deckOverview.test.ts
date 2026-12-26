import { describe, expect, it } from "vitest";
import { deckStats, filterSortDecks, groupDecksByColors } from "@/lib/deckOverview";
import type { Deck } from "@/lib/deckTypes";

const deck = (id: string, name: string, cmdr: string, ci: string[], created: string) =>
  ({ id, name, commander_name: cmdr, color_identity: ci, created_at: created }) as unknown as Deck;

const cards = [
  { deck_id: "a", name: "Krenko, Mob Boss", foil: false, is_commander: true, price_eur: 2, price_eur_foil: 5 },
  { deck_id: "a", name: "Sol Ring", foil: true, is_commander: false, price_eur: 1, price_eur_foil: 3.5 },
  { deck_id: "a", name: "Mana Crypt", foil: false, is_commander: false, price_eur: 150, price_eur_foil: null },
  { deck_id: "b", name: "Island", foil: true, is_commander: false, price_eur: 0.1, price_eur_foil: null },
];

describe("deckStats", () => {
  it("zählt Karten, Wert (Foilpreis) und fehlende Karten ohne Commander", () => {
    const s = deckStats(cards, new Set(["sol ring", "island"]));
    expect(s.a).toEqual({ cards: 3, value: 155.5, missing: 1 });
    expect(s.b).toEqual({ cards: 1, value: 0.1, missing: 0 });
  });
});

describe("filterSortDecks", () => {
  const decks = [deck("a", "Goblins", "Krenko", ["R"], "2026-01-02"), deck("b", "Superfriends", "Atraxa", ["W", "U", "B", "G"], "2026-01-03"), deck("c", "Artefakte", "Karn", [], "2026-01-01")];
  const stats = deckStats(cards, new Set());
  it("sucht in Name und Commander", () => {
    expect(filterSortDecks(decks, stats, { query: "atra" }).map((d) => d.id)).toEqual(["b"]);
    expect(filterSortDecks(decks, stats, { query: "gob" }).map((d) => d.id)).toEqual(["a"]);
  });
  it("filtert nach Farben (alle müssen enthalten sein) und farblos", () => {
    expect(filterSortDecks(decks, stats, { colors: ["W", "U"] }).map((d) => d.id)).toEqual(["b"]);
    expect(filterSortDecks(decks, stats, { colors: ["C"] }).map((d) => d.id)).toEqual(["c"]);
  });
  it("sortiert nach Neueste, Name und Wert", () => {
    expect(filterSortDecks(decks, stats, {}).map((d) => d.id)).toEqual(["b", "a", "c"]);
    expect(filterSortDecks(decks, stats, { sort: "name" }).map((d) => d.id)).toEqual(["c", "a", "b"]);
    expect(filterSortDecks(decks, stats, { sort: "value" })[0].id).toBe("a");
  });
});

describe("groupDecksByColors", () => {
  it("bündelt nach Farbkombination, unabhängig von der Farbreihenfolge", () => {
    const decks = [deck("a", "A", "x", ["B", "U"], ""), deck("b", "B", "x", [], ""), deck("c", "C", "x", ["U", "B"], ""), deck("d", "D", "x", ["G"], "")];
    const st = { cards: 100, value: 10, missing: 0 };
    const f = groupDecksByColors(decks, { a: st, c: st });
    expect(f.map((x) => [x.name, x.decks.map((d) => d.id), x.value])).toEqual([
      ["Mono-Grün", ["d"], 0],
      ["Dimir", ["a", "c"], 20],
      ["Farblos", ["b"], 0],
    ]);
  });
  it("kennt für alle 32 Kombinationen einen eigenen Namen", () => {
    const all = Array.from({ length: 32 }, (_, i) => deck(String(i), "", "", ["G", "R", "B", "U", "W"].filter((_, b) => i & (1 << b)), ""));
    const f = groupDecksByColors(all, {});
    expect(f).toHaveLength(32);
    expect(new Set(f.map((x) => x.name).filter(Boolean)).size).toBe(32);
  });
});
