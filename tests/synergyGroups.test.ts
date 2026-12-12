import { describe, expect, it } from "vitest";
import { groupSynergies } from "@/lib/synergyGroups";

const decks = [
  { id: "a", name: "Simic", identity: ["G", "U"], cards: ["Ohran Viper", "Snakeskin Veil", "Kiora"] },
  { id: "b", name: "Mono-R", identity: ["R"], cards: ["Mountain"] },
];

describe("groupSynergies", () => {
  it("ordnet komplette Combos im Deck als vorhanden ein", () => {
    const c = { id: "1", cards: ["Ohran Viper", "Snakeskin Veil"], produces: [], identity: ["G"] };
    const r = groupSynergies(decks, [c], [], []);
    expect(r.decks[0].present).toEqual([c]);
    expect(r.decks[0].extend).toEqual([]);
    expect(r.others.complete).toEqual([]);
  });

  it("schlägt passende Combos mit einer Deckkarte zum Erweitern vor", () => {
    const owned = { id: "2", cards: ["Kiora", "Freed Card"], produces: [], identity: ["U"] };
    const almost = { id: "3", cards: ["Kiora", "Missing Card"], produces: [], identity: ["G", "U"], missing: "Missing Card" };
    const r = groupSynergies(decks, [owned], [almost], []);
    expect(r.decks[0].extend.map((e) => e.id)).toEqual(["2", "3"]);
    expect(r.decks[0].extend[0].fromCollection).toEqual(["Freed Card"]);
    expect(r.decks[0].extend[1].fromCollection).toEqual([]);
    expect(r.decks[1].extend).toEqual([]);
  });

  it("lässt Combos außerhalb der Farbidentität oder ohne bekannte Identität bei den übrigen", () => {
    const red = { id: "4", cards: ["Kiora", "Shock"], produces: [], identity: ["U", "R"] };
    const unknown = { id: "5", cards: ["Kiora", "X"], produces: [] };
    const r = groupSynergies(decks, [red, unknown], [], []);
    expect(r.decks[0].extend).toEqual([]);
    expect(r.others.complete).toEqual([red, unknown]);
  });

  it("verteilt ungenutzte Karten auf ihr Deck", () => {
    const r = groupSynergies(decks, [], [], [{ deckId: "b", name: "Lightning Bolt" }]);
    expect(r.decks[1].cards).toHaveLength(1);
    expect(r.decks[0].cards).toHaveLength(0);
  });
});
