import { describe, expect, it } from "vitest";
import { changeField, colorTest, defaultRule, describeRule, isComplete, matchesAdvanced, type AdvRule } from "@/lib/advancedFilter";
import { DEFAULT_FILTERS, filterAndSortCards } from "@/lib/cardFilters";

const card = (name: string, o: Record<string, unknown> = {}) => ({
  id: name, name, name_de: null, type_line: "Instant", oracle_text: "", colors: [] as string[], cmc: 1, rarity: "common",
  set_code: "m21", foil: false, quantity: 1, price_eur: 1, price_eur_foil: null, for_trade: false, ...o,
});
const cards = [
  card("Lightning Bolt", { colors: ["R"], price_eur: 2, oracle_text: "deals 3 damage" }),
  card("Terminate", { colors: ["B", "R"], price_eur: 0.5, rarity: "uncommon" }),
  card("Counterspell", { colors: ["U"], price_eur: 1.2, for_trade: true }),
  card("Sol Ring", { type_line: "Artifact", price_eur: 3 }),
  card("Sol Ring", { id: "sr2", type_line: "Artifact", price_eur: 3, foil: true, price_eur_foil: 9 }),
  card("Krenko, Mob Boss", { colors: ["R"], type_line: "Legendary Creature — Goblin", cmc: 4, price_eur: 6, rarity: "rare" }),
];
const r = (o: Partial<AdvRule>): AdvRule => ({ id: Math.random().toString(), field: "name", op: "contains", value: "", ...o });
const run = (all: AdvRule[], any: AdvRule[] = [], ctx = {}) =>
  filterAndSortCards(cards, { ...DEFAULT_FILTERS, sort: "name", advanced: { all, any } }, ctx).map((c) => c.id);

describe("colorTest (Dynamics-Operatoren)", () => {
  it("Ist gleich, Ist ungleich, Enthält, Enthält nicht, Innerhalb von", () => {
    expect(colorTest(["B", "R"], ["R"], "contains")).toBe(true);
    expect(colorTest(["B", "R"], ["R"], "eq")).toBe(false);
    expect(colorTest(["B", "R"], ["R"], "ne")).toBe(true);
    expect(colorTest(["B", "R"], ["U"], "notContains")).toBe(true);
    expect(colorTest(["B", "R"], ["B", "R", "G"], "within")).toBe(true);
    expect(colorTest(["B", "R"], ["R"], "within")).toBe(false);
    expect(colorTest([], ["R"], "within")).toBe(true);
    expect(colorTest([], ["C"], "eq")).toBe(true);
    expect(colorTest(["R"], ["C"], "notContains")).toBe(true);
  });
});

describe("erweiterte Suche", () => {
  it("UND über alle Bedingungen", () => {
    expect(run([r({ field: "color", op: "contains", value: ["R"] }), r({ field: "price", op: "ge", value: 2 })])).toEqual(["Krenko, Mob Boss", "Lightning Bolt"]);
  });
  it("ODER-Gruppe: mindestens eine", () => {
    expect(run([], [r({ field: "type", op: "contains", value: ["artifact"] }), r({ field: "rarity", op: "eq", value: ["uncommon"] })])).toEqual(["Sol Ring", "sr2", "Terminate"]);
  });
  it("Text-Operatoren auf Name und Kartentext", () => {
    expect(run([r({ field: "name", op: "begins", value: "sol" })])).toEqual(["Sol Ring", "sr2"]);
    expect(run([r({ field: "name", op: "ends", value: "boss" })])).toEqual(["Krenko, Mob Boss"]);
    expect(run([r({ field: "text", op: "contains", value: "damage" })])).toEqual(["Lightning Bolt"]);
    expect(run([r({ field: "name", op: "notContains", value: "o" })])).toEqual(["Terminate"]);
  });
  it("Preis nutzt bei Foil den Foil-Preis, Anzahl zählt alle Drucke", () => {
    expect(run([r({ field: "price", op: "gt", value: 5 })])).toEqual(["Krenko, Mob Boss", "sr2"]);
    expect(run([r({ field: "quantity", op: "ge", value: 2 })])).toEqual(["Sol Ring", "sr2"]);
  });
  it("Deck: Ist gleich und Enthält (keine) Daten", () => {
    const ctx = { deckIdsOf: { "Krenko, Mob Boss": ["d1"], "Lightning Bolt": ["d1", "d2"] } };
    expect(run([r({ field: "deck", op: "hasData", value: "" })], [], ctx)).toEqual(["Krenko, Mob Boss", "Lightning Bolt"]);
    expect(run([r({ field: "deck", op: "eq", value: "d2" })], [], ctx)).toEqual(["Lightning Bolt"]);
    expect(run([r({ field: "deck", op: "noData", value: "" }), r({ field: "forTrade", op: "eq", value: true })], [], ctx)).toEqual(["Counterspell"]);
  });
  it("Ordner: Ist gleich, Ist ungleich und Enthält (keine) Daten", () => {
    const withF = cards.map((c) => ({ ...c, folder_ids: c.name === "Sol Ring" ? ["f1"] : c.name === "Terminate" ? ["f1", "f2"] : [] }));
    const go = (rule: AdvRule) => filterAndSortCards(withF, { ...DEFAULT_FILTERS, sort: "name", advanced: { all: [rule], any: [] } }).map((c) => c.id);
    expect(go(r({ field: "folder", op: "eq", value: "f2" }))).toEqual(["Terminate"]);
    expect(go(r({ field: "folder", op: "ne", value: "f1" }))).toEqual(["Counterspell", "Krenko, Mob Boss", "Lightning Bolt"]);
    expect(go(r({ field: "folder", op: "hasData", value: "" }))).toEqual(["Sol Ring", "sr2", "Terminate"]);
    expect(go(r({ field: "folder", op: "noData", value: "" }))).toHaveLength(3);
    expect(describeRule(r({ field: "folder", op: "noData", value: "" }))).toBe("Ordner: in keinem Ordner");
    expect(describeRule(r({ field: "folder", op: "eq", value: "f1" }), { folder: () => "Binder" })).toBe("Ordner ist gleich Binder");
  });
  it("Bedingungen ohne Wert werden ignoriert", () => {
    expect(isComplete(defaultRule("name", "a"))).toBe(false);
    expect(isComplete(defaultRule("foil", "a"))).toBe(true);
    expect(run([defaultRule("color", "x")])).toHaveLength(6);
    expect(matchesAdvanced(cards[0], { all: [], any: [defaultRule("price", "p")] }, { price: () => 1 })).toBe(true);
  });
  it("Feldwechsel behält passenden Operator, Beschreibung ist lesbar", () => {
    expect(changeField(r({ field: "name", op: "notContains" }), "color").op).toBe("notContains");
    expect(changeField(r({ field: "name", op: "begins" }), "price").op).toBe("eq");
    expect(describeRule(r({ field: "color", op: "within", value: ["B", "R"] }))).toBe("Farbe innerhalb von Schwarz, Rot");
    expect(describeRule(r({ field: "price", op: "gt", value: 5 }))).toBe("Preis größer als 5 €");
    expect(describeRule(r({ field: "deck", op: "noData", value: "" }))).toBe("Deck: in keinem Deck");
  });
});

describe("Schnellfilter ×2+ Doppelt", () => {
  it("schaltet die Bedingung Anzahl ≥ 2 ein und aus", async () => {
    const { hasDupesRule, toggleDupesRule } = await import("@/lib/advancedFilter");
    const on = toggleDupesRule(undefined, true);
    expect(hasDupesRule(on)).toBe(true);
    expect(on.all).toHaveLength(1);
    expect(toggleDupesRule(on, true).all).toHaveLength(1);
    expect(hasDupesRule(toggleDupesRule(on, false))).toBe(false);
  });
  it("filtert nach Anzahl über alle Drucke", async () => {
    const { toggleDupesRule } = await import("@/lib/advancedFilter");
    const { DEFAULT_FILTERS, filterAndSortCards } = await import("@/lib/cardFilters");
    const base = { rarity: null, set_code: null, type_line: null, colors: null, cmc: null, price_eur: null, price_eur_foil: null };
    const cards = [
      { ...base, id: "a", name: "Sol Ring", foil: false, quantity: 1 },
      { ...base, id: "b", name: "Sol Ring", foil: true, quantity: 1 },
      { ...base, id: "c", name: "Opt", foil: false, quantity: 1 },
    ];
    const out = filterAndSortCards(cards, { ...DEFAULT_FILTERS, advanced: toggleDupesRule(undefined, true) });
    expect(out.map((c) => c.id).sort()).toEqual(["a", "b"]);
  });
});
