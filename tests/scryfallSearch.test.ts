import { describe, it, expect } from "vitest";
import {
  buildSuggestionQuery,
  buildSuggestionUrl,
  colorIdentityToken,
  constructedCategories,
  ownedFirst,
} from "@/lib/scryfallSearch";

describe("colorIdentityToken", () => {
  it("normalisiert Farben in WUBRG-Reihenfolge und Kleinbuchstaben", () => {
    expect(colorIdentityToken(["B", "W", "U"])).toBe("wub");
    expect(colorIdentityToken(["G", "R"])).toBe("rg");
  });

  it("gibt für farblose Identität 'c' zurück", () => {
    expect(colorIdentityToken([])).toBe("c");
  });
});

describe("buildSuggestionQuery", () => {
  it("baut eine Query mit Oracle-Tag, Farbidentität und Commander-Legalität", () => {
    const q = buildSuggestionQuery("removal", ["W", "U", "B"]);
    expect(q).toContain("otag:removal");
    expect(q).toContain("id<=wub");
    expect(q).toContain("legal:commander");
  });

  it("nutzt für Draw den card-advantage-Tag", () => {
    expect(buildSuggestionQuery("draw", ["U"])).toContain("otag:card-advantage");
  });
});

describe("buildSuggestionUrl", () => {
  it("erzeugt eine gültige Scryfall-Such-URL mit edhrec-Sortierung", () => {
    const url = buildSuggestionUrl("ramp", ["G"]);
    expect(url.startsWith("https://api.scryfall.com/cards/search?")).toBe(true);
    expect(url).toContain("order=edhrec");
    expect(decodeURIComponent(url)).toContain("otag:ramp");
    expect(decodeURIComponent(url)).toContain("id<=g");
  });
});

describe("60-Karten-Formate", () => {
  it("sucht nur günstige Karten im Kartenpool des Formats", () => {
    expect(buildSuggestionQuery("removal", ["R"], "modern")).toBe("otag:removal id<=r legal:modern mv<=3 -t:land -otag:ramp -o:commander -is:funny");
    expect(buildSuggestionQuery("removal", ["R"], "brawl")).not.toContain("mv<=3");
  });
  it("Kategorien nach Lücken, Sideboard nur solange Platz ist", () => {
    const n = (count: number, name: string, type_line: string) => Array.from({ length: count }, () => ({ name, type_line, oracle_text: null, cmc: 1, colors: ["R"], is_commander: false }));
    const roles = new Map([["Bolt", ["removal" as const]], ["Opt", ["draw" as const]], ["Goblin", []]]);
    expect(constructedCategories(n(1, "Goblin", "Creature — Goblin"), 0, roles)).toEqual(["removal", "creature", "draw", "side"]);
    expect(constructedCategories([...n(12, "Goblin", "Creature — Goblin"), ...n(6, "Bolt", "Instant"), ...n(4, "Opt", "Instant")], 15, roles)).toEqual([]);
  });
  it("eigene Karten zuerst, keine Karte doppelt über die Gruppen", () => {
    const taken = new Set(["B"]);
    expect(ownedFirst([{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }], new Set(["d"]), taken, 2).map((c) => c.name)).toEqual(["D", "A"]);
    expect(taken.has("D")).toBe(true);
  });
});
