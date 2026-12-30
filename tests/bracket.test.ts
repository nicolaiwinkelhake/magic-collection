import { describe, it, expect } from "vitest";
import { analyzeBracket, type BracketCardLike } from "@/lib/bracket";
import { bracketExtras, toBracketFlags } from "@/lib/commanderSpellbook";

function card(partial: Partial<BracketCardLike>): BracketCardLike {
  return {
    name: partial.name ?? "Test",
    type_line: partial.type_line ?? "Creature",
    oracle_text: partial.oracle_text ?? "",
    is_commander: partial.is_commander ?? false,
  };
}

// Beispiel-Game-Changer-Liste (wird real von Scryfall geladen)
const GC = ["Rhystic Study", "Cyclonic Rift", "Demonic Tutor", "Smothering Tithe"];

describe("analyzeBracket", () => {
  it("ohne Game Changer → Bracket 2 (casual)", () => {
    const res = analyzeBracket([card({ name: "Llanowar Elves" })], GC);
    expect(res.bracket).toBe(2);
    expect(res.gameChangers).toHaveLength(0);
  });

  it("1–3 Game Changer → Bracket 3", () => {
    const res = analyzeBracket(
      [card({ name: "Rhystic Study" }), card({ name: "Cyclonic Rift" })],
      GC
    );
    expect(res.bracket).toBe(3);
    expect(res.gameChangers).toEqual(["Rhystic Study", "Cyclonic Rift"]);
  });

  it("4–6 Game Changer → Bracket 4", () => {
    const res = analyzeBracket(
      GC.map((name) => card({ name })),
      GC
    );
    expect(res.bracket).toBe(4);
    expect(res.signals.gameChangerCount).toBe(4);
  });

  it("Massen-Landzerstörung → Bracket 5", () => {
    const res = analyzeBracket(
      [card({ name: "Armageddon", oracle_text: "Destroy all lands." })],
      GC
    );
    expect(res.bracket).toBe(5);
    expect(res.signals.massLandDenial).toContain("Armageddon");
  });

  it("erkennt Game Changer unabhängig von Groß-/Kleinschreibung", () => {
    const res = analyzeBracket([card({ name: "rhystic study" })], GC);
    expect(res.gameChangers).toEqual(["rhystic study"]);
    expect(res.bracket).toBe(3);
  });

  it("liefert immer eine Begründung", () => {
    const res = analyzeBracket([card({ name: "Forest", type_line: "Basic Land" })], GC);
    expect(res.reasons.length).toBeGreaterThan(0);
  });
});

describe("Bracket-Regeln vom 14.12.2026", () => {
  const named = (...names: string[]) => names.map((name) => card({ name }));
  const bracketOf = (names: string[]) => analyzeBracket(named(...names), names).bracket;
  const turn = (name: string, oracle_text = "Take an extra turn after this one.") => card({ name, oracle_text });

  it("6 Game Changer → 4, 7 → 5", () => {
    expect(bracketOf(["A", "B", "C", "D", "E", "F"])).toBe(4);
    expect(bracketOf(["A", "B", "C", "D", "E", "F", "G"])).toBe(5);
  });

  it("schnelles Mana von der Liste: 1–3 → 4, ab 4 → 5", () => {
    expect(bracketOf(["Mox Opal"])).toBe(4);
    expect(bracketOf(["Mox Opal", "Mox Amber", "Mana Vault"])).toBe(4);
    expect(bracketOf(["Mox Opal", "Mox Amber", "Mana Vault", "Chrome Mox"])).toBe(5);
  });

  it("Sol Ring hebt nicht an", () => {
    expect(analyzeBracket([card({ name: "Sol Ring", oracle_text: "{T}: Add {C}{C}." })], GC).bracket).toBe(2);
  });

  it("eine Extrazug-Karte ist in Ordnung, zwei oder ein Mehrfach-Extrazug nicht", () => {
    expect(analyzeBracket([turn("Time Warp")], GC).bracket).toBe(2);
    expect(analyzeBracket([turn("Time Warp"), turn("Temporal Manipulation")], GC).bracket).toBe(4);
    expect(analyzeBracket([turn("Time Stretch", "Target player takes two extra turns after this one.")], GC).bracket).toBe(4);
    expect(analyzeBracket([turn("Time Warp"), turn("Ral Zarek")], GC, { unlikelyExtraTurns: ["Ral Zarek"] }).bracket).toBe(2);
  });

  it("Landzerstörung: Aufzählungen ja, Nichtland-Karten nein", () => {
    const of = (oracle_text: string) => analyzeBracket([card({ oracle_text })], GC).bracket;
    expect(of("Destroy all artifacts, creatures, and lands. They can't be regenerated.")).toBe(5);
    expect(of("Destroy all nonland permanents.")).toBe(2);
    expect(of("Destroy all permanents except for artifacts and lands.")).toBe(2);
    expect(of("Each player sacrifices a land.")).toBe(2);
  });

  it("Spellbook hat Vorrang vor der Textsuche", () => {
    const ajani = card({ name: "Ajani Vengeant", oracle_text: "−7: Destroy all lands target player controls." });
    expect(analyzeBracket([ajani], GC, { massLandDenial: [] }).bracket).toBe(2);
    const emrakul = turn("Emrakul, the Promised End", "After that turn, that player takes an extra turn.");
    expect(analyzeBracket([emrakul, turn("Time Warp")], GC, { extraTurns: [] }).bracket).toBe(2);
  });

  it("vergleicht doppelseitige Karten über die Vorderseite", () => {
    const res = analyzeBracket(named("Tergrid, God of Fright"), ["Tergrid, God of Fright // Tergrid's Lantern"]);
    expect(res.bracket).toBe(3);
  });
});

describe("Spellbook-Regeln (neues Antwortformat)", () => {
  const reason = (rule: string, cards: string[], variants: string[] = []) => ({ rule, cards, variants, notAllowed: [], judgementCall: [] });
  const combo = (id: string, cards: string[]) => ({ id, cards, produces: [], description: "", popularity: 0 });

  it("altes oder fremdes Format gilt als Ausfall", () => {
    expect(toBracketFlags({ cards: [] })).toBeNull();
    expect(toBracketFlags(null)).toBeNull();
  });

  it("liest Karten und löst Combos über die Variante auf", () => {
    const flags = toBracketFlags({
      reasons: [reason("mass_land_denial", ["Armageddon"]), reason("two_card_combo", [], ["1-2"]), reason("contextual_two_card_combo", [], ["3-4"])],
    });
    const extras = bracketExtras(flags, { included: [combo("1-2", ["A", "B"]), combo("3-4", ["C", "D"])], almostIncluded: [] });
    expect(extras).toMatchObject({ massLandDenial: ["Armageddon"], twoCardCombos: [["A", "B"]], contextualCombos: [["C", "D"]] });
  });

  it("Combo mit Voraussetzungen ist nur ein Hinweis", () => {
    const res = analyzeBracket([card({ name: "C" }), card({ name: "D" })], [], { contextualCombos: [["C", "D"]] });
    expect(res.bracket).toBe(2);
    expect(res.reasons.join(" ")).toContain("C + D");
  });
});
