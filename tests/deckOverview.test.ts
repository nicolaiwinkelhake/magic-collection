import { describe, expect, it } from "vitest";
import { deckCardsValue, deckSnapshotValues, deckStats, filterSortDecks, groupDecksByColors, usedFormats, deckFace, missingCopies } from "@/lib/deckOverview";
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
    const s = deckStats(cards, new Map([["sol ring", 1], ["island", 1]]));
    expect(s.a).toEqual({ cards: 3, value: 155.5, missing: 1 });
    expect(s.b).toEqual({ cards: 1, value: 0.1, missing: 0 });
  });
  it("zählt im Testdeck nur den Wert von Karten aus der Sammlung (auch beim Commander)", () => {
    const owned = new Set(["sol ring"]);
    const s = deckStats(cards, new Map([...owned].map((n) => [n, 1])), true);
    expect(s.a).toEqual({ cards: 3, value: 3.5, missing: 1 });
    expect(s.b).toEqual({ cards: 1, value: 0, missing: 1 });
    expect(deckCardsValue(cards.slice(0, 3), true, owned)).toBe(3.5);
    expect(deckCardsValue(cards.slice(0, 3), false, owned)).toBe(155.5);
  });
});

describe("deckSnapshotValues", () => {
  it("rechnet Testdecks nur mit Karten des Besitzers, normale Decks voll", () => {
    const list = [
      { deck_id: "t", name: "Sol Ring", price_eur: 1 },
      { deck_id: "t", name: "Mana Crypt", price_eur: 150 },
      { deck_id: "n", name: "Mana Crypt", price_eur: 150 },
      { deck_id: "leer", name: "Mana Crypt", price_eur: 150 },
    ];
    const decks = [
      { id: "t", user_id: "u1", is_test: true },
      { id: "n", user_id: "u1", is_test: false },
      { id: "leer", user_id: "u3", is_test: true },
    ];
    const owned = new Map([["u1", new Set(["sol ring"])], ["u2", new Set(["mana crypt"])]]);
    expect([...deckSnapshotValues(list, decks, owned)]).toEqual([["t", 1], ["n", 150], ["leer", 0]]);
  });
});

describe("filterSortDecks", () => {
  const decks = [deck("a", "Goblins", "Krenko", ["R"], "2026-01-02"), deck("b", "Superfriends", "Atraxa", ["W", "U", "B", "G"], "2026-01-03"), deck("c", "Artefakte", "Karn", [], "2026-01-01")];
  const stats = deckStats(cards, new Map());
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

describe("Format-Filter", () => {
  it("zählt vorkommende Formate und filtert (ohne Format = Commander)", () => {
    const decks = [deck("a", "A", "x", [], ""), { ...deck("b", "B", "x", [], ""), format: "brawl" }];
    expect(usedFormats(decks).map((f) => [f.format.key, f.count])).toEqual([["commander", 1], ["brawl", 1]]);
    expect(filterSortDecks(decks, {}, { format: "brawl" }).map((d) => d.id)).toEqual(["b"]);
    expect(filterSortDecks(decks, {}, { format: "commander" }).map((d) => d.id)).toEqual(["a"]);
  });
});

describe("Decks ohne Commander", () => {
  it("fehlende Karten zählen je Kopie, Standardländer nur ganz oder gar nicht", () => {
    const c = (name: string, is_commander = false) => ({ name, is_commander });
    const cards = [c("Lightning Bolt"), c("Lightning Bolt"), c("Lightning Bolt"), c("Mountain"), c("Mountain"), c("Krenko", true)];
    expect(missingCopies(cards, new Map([["lightning bolt", 1], ["mountain", 1]])).map((x) => x.name)).toEqual(["Lightning Bolt", "Lightning Bolt"]);
    expect(missingCopies(cards, new Map([["lightning bolt", 4]])).map((x) => x.name)).toEqual(["Mountain", "Mountain"]);
  });
  it("Farben aus den Zaubern, Titelbild = wertvollste Karte (keine Länder)", () => {
    const card = (type_line: string, colors: string[], image_url: string, price_eur: number) => ({ type_line, colors, image_url, foil: false, price_eur, price_eur_foil: null });
    expect(deckFace([card("Instant", ["R"], "bolt", 1), card("Creature", ["G", "R"], "goyf", 20), card("Land", [], "fetch", 50)])).toEqual({
      color_identity: ["R", "G"],
      commander_image_url: "goyf",
    });
    expect(deckFace([])).toEqual({ color_identity: [], commander_image_url: null });
  });
});
