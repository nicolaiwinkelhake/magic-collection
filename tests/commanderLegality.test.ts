import { describe, expect, it } from "vitest";
import { canBeCommander, checkCommanderLegality, copyLimit, validPair, type LegalityCard } from "@/lib/commanderLegality";

const card = (name: string, o: Partial<LegalityCard> = {}): LegalityCard => ({
  name,
  type_line: "Instant",
  oracle_text: "",
  colors: [],
  color_identity: [],
  is_commander: false,
  ...o,
});
const cmd = (name: string, o: Partial<LegalityCard> = {}) =>
  card(name, { type_line: "Legendary Creature — Elf", is_commander: true, color_identity: ["G"], ...o });
const forest = () => card("Forest", { type_line: "Basic Land — Forest" });
const deckOf = (commanders: LegalityCard[], rest: LegalityCard[]) => {
  const fill = Array.from({ length: 100 - commanders.length - rest.length }, () => forest());
  return [...commanders, ...rest, ...fill];
};
const byKey = (r: ReturnType<typeof checkCommanderLegality>, k: string) => r.checks.find((c) => c.key === k)!;

describe("Commander-Legalität", () => {
  it("legales Deck: 100 Karten, Commander, Standardländer mehrfach", () => {
    const r = checkCommanderLegality(deckOf([cmd("Elfenkönig")], [card("Llanowar Elves", { color_identity: ["G"] })]), new Set());
    expect(r.legal).toBe(true);
  });

  it("falsche Deckgröße", () => {
    const r = checkCommanderLegality([cmd("A"), forest()], new Set());
    expect(byKey(r, "size").ok).toBe(false);
    expect(byKey(r, "size").detail).toContain("es fehlen 98");
  });

  it("doppelte Karten, Ausnahmen für Relentless Rats und Seven Dwarves", () => {
    const rats = card("Relentless Rats", { oracle_text: "A deck can have any number of cards named Relentless Rats." });
    const dwarf = card("Seven Dwarves", { oracle_text: "A deck can have up to seven cards named Seven Dwarves." });
    expect(copyLimit(rats)).toBe(Infinity);
    expect(copyLimit(dwarf)).toBe(7);
    const r = checkCommanderLegality(deckOf([cmd("A")], [card("Sol Ring"), card("Sol Ring"), rats, rats, rats]), new Set());
    expect(byKey(r, "singleton").ok).toBe(false);
    expect(byKey(r, "singleton").cards).toEqual(["2× Sol Ring"]);
  });

  it("Farbidentität und Bannliste", () => {
    const r = checkCommanderLegality(
      deckOf([cmd("A")], [card("Counterspell", { color_identity: ["U"] }), card("Mana Crypt")]),
      new Set(["Mana Crypt"]),
    );
    expect(byKey(r, "identity").cards).toEqual(["Counterspell"]);
    expect(byKey(r, "banned").cards).toEqual(["Mana Crypt"]);
    expect(r.legal).toBe(false);
  });

  it("Commander-Regeln: Nicht-Legende, Planeswalker mit Erlaubnis, Paare", () => {
    expect(canBeCommander(card("Grizzly Bears", { type_line: "Creature — Bear" }))).toBe(false);
    expect(canBeCommander(card("Teferi", { type_line: "Legendary Planeswalker — Teferi", oracle_text: "Teferi can be your commander." }))).toBe(true);
    const p = (n: string) => cmd(n, { oracle_text: "Partner (You can have two commanders if both have partner.)" });
    expect(validPair(p("Thrasios"), p("Tymna"))).toBe(true);
    expect(validPair(p("Thrasios"), cmd("Krenko"))).toBe(false);
    const pw = (n: string, other: string) => cmd(n, { oracle_text: `Partner with ${other} (When this creature enters, target player may put ${other} into their hand.)` });
    expect(validPair(pw("Pir, Imaginative Rascal", "Toothy, Imaginary Friend"), pw("Toothy, Imaginary Friend", "Pir, Imaginative Rascal"))).toBe(true);
    const bg = card("Raised by Giants", { type_line: "Legendary Enchantment — Background", is_commander: true });
    const chooser = cmd("Wilson", { oracle_text: "Choose a Background (You can have a Background as a second commander.)" });
    expect(validPair(chooser, bg)).toBe(true);
    const r = checkCommanderLegality(deckOf([chooser, bg], []), new Set());
    expect(byKey(r, "commander").ok).toBe(true);
    const r2 = checkCommanderLegality(deckOf([cmd("A"), cmd("B")], []), new Set());
    expect(byKey(r2, "commander").ok).toBe(false);
  });

  it("ohne Bannliste (nicht geladen) fehlt nur diese Prüfung", () => {
    const r = checkCommanderLegality(deckOf([cmd("A")], []), null);
    expect(r.checks.some((c) => c.key === "banned")).toBe(false);
  });
});
