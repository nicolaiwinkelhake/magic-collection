import { describe, expect, it } from "vitest";
import { planRemoval, planWishlistRemoval, stepsFromTakes, type RemovableCard, type RemoveEntry } from "@/lib/bulkRemove";

const card = (id: string, name: string, o: Partial<RemovableCard> = {}): RemovableCard => ({
  id, name, name_de: null, set_code: "m11", collector_number: "1", foil: false, quantity: 1, price_eur: 1, price_eur_foil: 3, ...o,
});
const e = (name: string, quantity = 1, o: Partial<RemoveEntry> = {}): RemoveEntry => ({ name, quantity, foil: false, line: 1, ...o });

describe("Karten per Liste entfernen", () => {
  it("Menge verringern, ganz entfernen, deutsch und Groß-/Kleinschreibung", () => {
    const cards = [card("a", "Sol Ring", { quantity: 3 }), card("b", "Lightning Bolt", { name_de: "Blitzschlag" })];
    const p = planRemoval([e("sol ring", 2), e("Blitzschlag")], cards);
    expect(p.steps).toEqual([
      { id: "a", name: "Sol Ring", set: "m11", foil: false, remove: 2, remaining: 1 },
      { id: "b", name: "Lightning Bolt", set: "m11", foil: false, remove: 1, remaining: 0 },
    ]);
    expect(p.notFound).toEqual([]);
  });

  it("ohne Angabe zuerst Nicht-Foil und günstigste Version; Foil nur bei *F*", () => {
    const cards = [
      card("teuer", "Sol Ring", { set_code: "lea", price_eur: 900 }),
      card("billig", "Sol Ring", { set_code: "c21", price_eur: 1 }),
      card("foil", "Sol Ring", { set_code: "cmm", foil: true }),
    ];
    expect(planRemoval([e("Sol Ring")], cards).steps.map((s) => s.id)).toEqual(["billig"]);
    expect(planRemoval([e("Sol Ring", 1, { foil: true })], cards).steps.map((s) => s.id)).toEqual(["foil"]);
    expect(planRemoval([e("Sol Ring", 3)], cards).steps.map((s) => s.id)).toEqual(["billig", "teuer", "foil"]);
  });

  it("Set-Angabe: genau diese Version, sonst andere Version mit Hinweis", () => {
    const cards = [card("x", "Counterspell", { set_code: "mh2", collector_number: "267" }), card("y", "Counterspell", { set_code: "7ed" })];
    const exact = planRemoval([e("Counterspell", 1, { set: "MH2", collectorNumber: "267" })], cards);
    expect(exact.steps[0].id).toBe("x");
    expect(exact.otherVersion).toEqual([]);
    const other = planRemoval([e("Counterspell", 1, { set: "lea" })], cards);
    expect(other.otherVersion).toHaveLength(1);
    expect(other.steps).toHaveLength(1);
  });

  it("nicht vorhanden, zu wenig vorhanden, gleiche Karte in zwei Zeilen", () => {
    const cards = [card("a", "Sol Ring", { quantity: 2 })];
    const p = planRemoval([e("Black Lotus"), e("Sol Ring", 1), e("Sol Ring", 3)], cards);
    expect(p.notFound.map((x) => x.name)).toEqual(["Black Lotus"]);
    expect(p.steps).toEqual([{ id: "a", name: "Sol Ring", set: "m11", foil: false, remove: 2, remaining: 0 }]);
    expect(p.short).toEqual([{ entry: e("Sol Ring", 3), found: 1 }]);
  });

  it("Gruppen: alle Versionen als Auswahl, Vorschlag vorbelegt; Schritte aus geänderten Mengen", () => {
    const cards = [card("a", "Sol Ring", { set_code: "c13", price_eur: 1.2 }), card("b", "Sol Ring", { set_code: "who", foil: true }), card("c", "Sol Ring", { set_code: "soc", price_eur: 1.4 })];
    const p = planRemoval([e("Sol Ring")], cards);
    expect(p.groups[0].candidates.map((x) => [x.card.id, x.take])).toEqual([["a", 1], ["c", 0], ["b", 0]]);
    expect(stepsFromTakes(cards, { a: 0, b: 1, c: 1 }).map((s) => s.id)).toEqual(["b", "c"]);
  });

  it("Wunschliste: alle Versionen einer Karte", () => {
    const r = planWishlistRemoval([e("Sol Ring"), e("Nichts")], [{ id: "1", name: "Sol Ring" }, { id: "2", name: "Sol Ring" }, { id: "3", name: "Brainstorm" }]);
    expect(r.ids).toEqual(["1", "2"]);
    expect(r.notFound.map((x) => x.name)).toEqual(["Nichts"]);
  });
});
