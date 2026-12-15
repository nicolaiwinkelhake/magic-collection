import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS, activeFilterCount, filterAndSortCards, resetFilters, setCodes } from "@/lib/cardFilters";

const c = (name: string, o: Partial<Record<string, unknown>> = {}) => ({
  name,
  name_de: null as string | null,
  rarity: "common",
  set_code: "abc",
  type_line: "Instant",
  colors: [] as string[],
  cmc: 1,
  foil: false,
  price_eur: 1,
  price_eur_foil: null as number | null,
  ...o,
});

describe("filterAndSortCards", () => {
  const cards = [
    c("Lightning Bolt", { colors: ["R"], rarity: "uncommon", price_eur: 2, name_de: "Blitzschlag" }),
    c("Sol Ring", { type_line: "Artifact", set_code: "c21", price_eur: 3 }),
    c("Counterspell", { colors: ["U"], cmc: 2, price_eur: 1.5 }),
    c("Atraxa", { colors: ["W", "U", "B", "G"], rarity: "mythic", type_line: "Legendary Creature", price_eur: 9 }),
  ];

  it("sortiert nach Farbe (WUBRG, mehrfarbig, farblos)", () => {
    expect(filterAndSortCards(cards, DEFAULT_FILTERS).map((x) => x.name)).toEqual(["Counterspell", "Lightning Bolt", "Atraxa", "Sol Ring"]);
  });

  it("Farblos findet nur Karten ohne Farbe", () => {
    expect(filterAndSortCards(cards, { ...DEFAULT_FILTERS, colors: ["C"] }).map((x) => x.name)).toEqual(["Sol Ring"]);
  });

  it("sucht deutsch und englisch, filtert Farbe, Seltenheit, Typ, Set", () => {
    expect(filterAndSortCards(cards, { ...DEFAULT_FILTERS, search: "blitz" }).map((x) => x.name)).toEqual(["Lightning Bolt"]);
    // Standard „Enthält“: Blau zeigt auch mehrfarbige Karten mit Blau
    expect(filterAndSortCards(cards, { ...DEFAULT_FILTERS, colors: ["U"] }).map((x) => x.name)).toEqual(["Counterspell", "Atraxa"]);
    // „Ist gleich“: genau die gewählten Farben
    expect(filterAndSortCards(cards, { ...DEFAULT_FILTERS, colors: ["U"], colorMode: "exact" }).map((x) => x.name)).toEqual(["Counterspell"]);
    expect(filterAndSortCards(cards, { ...DEFAULT_FILTERS, colors: ["G", "B", "U", "W"], colorMode: "exact" }).map((x) => x.name)).toEqual(["Atraxa"]);
    expect(filterAndSortCards(cards, { ...DEFAULT_FILTERS, colors: ["U", "W"], colorMode: "exact" })).toHaveLength(0);
    expect(filterAndSortCards(cards, { ...DEFAULT_FILTERS, rarities: ["mythic"] })).toHaveLength(1);
    expect(filterAndSortCards(cards, { ...DEFAULT_FILTERS, types: ["creature"] })[0].name).toBe("Atraxa");
    expect(filterAndSortCards(cards, { ...DEFAULT_FILTERS, set: "c21" })[0].name).toBe("Sol Ring");
  });

  it("sortiert nach Preis absteigend und Name", () => {
    expect(filterAndSortCards(cards, { ...DEFAULT_FILTERS, sort: "price" })[0].name).toBe("Atraxa");
    expect(filterAndSortCards(cards, { ...DEFAULT_FILTERS, sort: "name" })[0].name).toBe("Atraxa");
  });

  it("liefert die Set-Kürzel", () => {
    expect(setCodes(cards)).toEqual(["abc", "c21"]);
  });
});

describe("Suche im Kartentext", () => {
  const list = [
    c("Serra Angel", { type_line: "Creature — Angel", oracle_text: "Flying, vigilance" } as never),
    c("Divination", { type_line: "Sorcery", oracle_text: "Draw two cards." } as never),
    c("Flying Men", { type_line: "Creature — Human", oracle_text: "Flying" } as never),
  ];
  it("ohne Schalter nur im Namen", () => {
    expect(filterAndSortCards(list, { ...DEFAULT_FILTERS, sort: "name", search: "flying" }).map((x) => x.name)).toEqual(["Flying Men"]);
  });
  it("mit Schalter auch in Typzeile und Regeltext, alle Wörter", () => {
    const f = { ...DEFAULT_FILTERS, sort: "name" as const, inText: true };
    expect(filterAndSortCards(list, { ...f, search: "flying" }).map((x) => x.name)).toEqual(["Flying Men", "Serra Angel"]);
    expect(filterAndSortCards(list, { ...f, search: "draw cards" }).map((x) => x.name)).toEqual(["Divination"]);
    expect(filterAndSortCards(list, { ...f, search: "angel vigilance" }).map((x) => x.name)).toEqual(["Serra Angel"]);
    expect(filterAndSortCards(list, { ...f, search: "trample" })).toEqual([]);
  });
});

describe("Filter-Blatt", () => {
  const list = [
    c("Lightning Bolt", { id: "1", colors: ["R"], color_identity: ["R"], cmc: 1, price_eur: 2, created_at: "2026-01-01" }),
    c("Atraxa", { id: "2", colors: ["W", "U", "B", "G"], color_identity: ["W", "U", "B", "G"], cmc: 4, type_line: "Legendary Creature — Phyrexian Angel", price_eur: 25, created_at: "2026-03-01" }),
    c("Sol Ring", { id: "3", type_line: "Artifact", cmc: 1, price_eur: 1.5, created_at: "2026-02-01" }),
    c("Birds of Paradise", { id: "4", colors: ["G"], color_identity: ["G"], cmc: 1, type_line: "Creature — Bird", price_eur: 6, quantity: 1 }),
    c("Birds of Paradise", { id: "5", colors: ["G"], color_identity: ["G"], cmc: 1, type_line: "Creature — Bird", foil: true, price_eur: 6, price_eur_foil: 0.5, quantity: 1 }),
    c("Golos", { id: "6", colors: [], color_identity: ["W", "U", "B", "R", "G"], cmc: 7, type_line: "Legendary Artifact Creature", price_eur: 0.4 }),
  ];
  const names = (f: Partial<typeof DEFAULT_FILTERS>, ctx = {}) => filterAndSortCards(list, { ...DEFAULT_FILTERS, sort: "name", ...f }, ctx).map((x) => x.name);

  it("Farbmodus: enthält und ohne diese", () => {
    expect(names({ colors: ["G"], colorMode: "contains" })).toEqual(["Atraxa", "Birds of Paradise", "Birds of Paradise"]);
    // ohne Grün: alles außer Atraxa und Birds (farblose Karten bleiben)
    expect(names({ colors: ["G"], colorMode: "without" })).toEqual(["Golos", "Lightning Bolt", "Sol Ring"]);
    expect(names({ colors: ["R", "G"], colorMode: "without" })).toEqual(["Golos", "Sol Ring"]);
    // ohne Farblos: nur farbige Karten
    expect(names({ colors: ["C"], colorMode: "without" })).toEqual(["Atraxa", "Birds of Paradise", "Birds of Paradise", "Lightning Bolt"]);
    // Innerhalb von: passt in ein Deck mit diesen Farben (Farbidentität, farblose immer)
    expect(names({ colors: ["R"], colorMode: "identity" })).toEqual(["Lightning Bolt", "Sol Ring"]);
    expect(names({ colors: ["G", "R"], colorMode: "identity" })).toEqual(["Birds of Paradise", "Birds of Paradise", "Lightning Bolt", "Sol Ring"]);
    // Ist ungleich: alles außer genau Grün
    expect(names({ colors: ["G"], colorMode: "notequal" })).toEqual(["Atraxa", "Golos", "Lightning Bolt", "Sol Ring"]);
  });

  it("Farblos lässt sich mit Farben kombinieren", () => {
    // Enthält/Ist gleich: farblos ODER passt zu den Farben
    expect(names({ colors: ["R", "C"], colorMode: "contains" })).toEqual(["Golos", "Lightning Bolt", "Sol Ring"]);
    expect(names({ colors: ["G", "C"], colorMode: "exact" })).toEqual(["Birds of Paradise", "Birds of Paradise", "Golos", "Sol Ring"]);
    // Ohne/Ist ungleich: nicht farblos UND passt
    expect(names({ colors: ["G", "C"], colorMode: "without" })).toEqual(["Lightning Bolt"]);
    expect(names({ colors: ["G", "C"], colorMode: "notequal" })).toEqual(["Atraxa", "Lightning Bolt"]);
    // Innerhalb von: farblose sind ohnehin dabei
    expect(names({ colors: ["R", "C"], colorMode: "identity" })).toEqual(["Lightning Bolt", "Sol Ring"]);
  });

  it("Typen: ODER, Legendär zusätzlich", () => {
    expect(names({ types: ["artifact", "instant"] })).toEqual(["Golos", "Lightning Bolt", "Sol Ring"]);
    expect(names({ types: ["creature", "legendary"] })).toEqual(["Atraxa", "Golos"]);
  });

  it("Manawert (6+), Preisstufen mit Foil-Preis, Seltenheiten", () => {
    expect(names({ cmc: [6] })).toEqual(["Golos"]);
    expect(names({ cmc: [4, 6] })).toEqual(["Atraxa", "Golos"]);
    expect(names({ prices: ["lt1"] })).toEqual(["Birds of Paradise", "Golos"]);
    expect(names({ prices: ["1to5", "gt20"] })).toEqual(["Atraxa", "Lightning Bolt", "Sol Ring"]);
    expect(names({ rarities: ["common", "mythic"] })).toHaveLength(6);
  });

  it("Doppelt zählt alle Drucke eines Namens, Deck-Filter nutzt die Zuordnung", () => {
    expect(names({ dupes: true })).toEqual(["Birds of Paradise", "Birds of Paradise"]);
    const ctx = { deckIdsOf: { "2": ["d1"], "3": ["d1", "d2"] } };
    expect(names({ deck: "d1" }, ctx)).toEqual(["Atraxa", "Sol Ring"]);
    expect(names({ deck: "none" }, ctx)).toEqual(["Birds of Paradise", "Birds of Paradise", "Golos", "Lightning Bolt"]);
  });

  it("Neueste zuerst, Reihenfolge umkehrbar", () => {
    expect(filterAndSortCards(list, { ...DEFAULT_FILTERS, sort: "newest" })[0].name).toBe("Atraxa");
    expect(names({ desc: true })[0]).toBe("Sol Ring");
    expect(filterAndSortCards(list, { ...DEFAULT_FILTERS, sort: "price", desc: false })[0].name).toBe("Golos");
  });

  it("zählt aktive Filter und setzt zurück", () => {
    const f = { ...DEFAULT_FILTERS, colors: ["W", "U"], types: ["creature" as const], deck: "d1", sort: "cmc" as const };
    expect(activeFilterCount(f)).toBe(3);
    expect(resetFilters(f)).toEqual({ ...DEFAULT_FILTERS, inText: undefined, sort: "cmc", desc: undefined, group: "none" });
  });
});
