import { describe, expect, it } from "vitest";
import { canBeCommander, checkDeckLegality, copyLimit, validPair, type LegalityCard } from "@/lib/commanderLegality";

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
const byKey = (r: ReturnType<typeof checkDeckLegality>, k: string) => r.checks.find((c) => c.key === k)!;

describe("Commander-Legalität", () => {
  it("legales Deck: 100 Karten, Commander, Standardländer mehrfach", () => {
    const r = checkDeckLegality(deckOf([cmd("Elfenkönig")], [card("Llanowar Elves", { color_identity: ["G"] })]), new Map());
    expect(r.legal).toBe(true);
  });

  it("falsche Deckgröße", () => {
    const r = checkDeckLegality([cmd("A"), forest()], new Map());
    expect(byKey(r, "size").ok).toBe(false);
    expect(byKey(r, "size").detail).toContain("es fehlen 98");
  });

  it("doppelte Karten, Ausnahmen für Relentless Rats und Seven Dwarves", () => {
    const rats = card("Relentless Rats", { oracle_text: "A deck can have any number of cards named Relentless Rats." });
    const dwarf = card("Seven Dwarves", { oracle_text: "A deck can have up to seven cards named Seven Dwarves." });
    expect(copyLimit(rats)).toBe(Infinity);
    expect(copyLimit(dwarf)).toBe(7);
    const r = checkDeckLegality(deckOf([cmd("A")], [card("Sol Ring"), card("Sol Ring"), rats, rats, rats]), new Map());
    expect(byKey(r, "singleton").ok).toBe(false);
    expect(byKey(r, "singleton").cards).toEqual(["2× Sol Ring"]);
  });

  it("Farbidentität und Bannliste", () => {
    const r = checkDeckLegality(
      deckOf([cmd("A")], [card("Counterspell", { color_identity: ["U"] }), card("Mana Crypt")]),
      new Map([["Mana Crypt", "banned"]]),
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
    const r = checkDeckLegality(deckOf([chooser, bg], []), new Map());
    expect(byKey(r, "commander").ok).toBe(true);
    const r2 = checkDeckLegality(deckOf([cmd("A"), cmd("B")], []), new Map());
    expect(byKey(r2, "commander").ok).toBe(false);
  });

  it("ohne Bannliste (nicht geladen) fehlt nur diese Prüfung", () => {
    const r = checkDeckLegality(deckOf([cmd("A")], []), null);
    expect(r.checks.some((c) => c.key === "banned")).toBe(false);
  });

  it("Standard Brawl: 60 Karten, Planeswalker als Commander, Kartenpool", () => {
    const pw = cmd("Vivien", { type_line: "Legendary Planeswalker — Vivien" });
    const deck = [pw, card("Sol Ring"), ...Array.from({ length: 58 }, forest)];
    const r = checkDeckLegality(deck, new Map([["Sol Ring", "not_legal"], ["Vivien", "legal"]]), "standardbrawl");
    expect(byKey(r, "size").ok).toBe(true);
    expect(byKey(r, "commander").ok).toBe(true);
    expect(byKey(r, "pool").cards).toEqual(["Sol Ring"]);
    expect(byKey(checkDeckLegality(deck, new Map()), "commander").ok).toBe(false);
  });

  it("Pauper Commander: nicht legendäre Kreatur, Seltenheit über den Kartenpool", () => {
    const drake = cmd("Crackling Drake", { type_line: "Creature — Drake" });
    const deck = deckOf([drake], []);
    expect(checkDeckLegality(deck, new Map([["Crackling Drake", "legal"]]), "paupercommander").legal).toBe(true);
    expect(checkDeckLegality(deck, new Map([["Crackling Drake", "not_legal"]]), "paupercommander").legal).toBe(false);
  });

  it("Duel Commander: „restricted“ ist nur als Commander verboten", () => {
    const pool = new Map([["Derevi", "restricted"]]);
    expect(byKey(checkDeckLegality(deckOf([cmd("Derevi")], []), pool, "duel"), "banned").ok).toBe(false);
    expect(byKey(checkDeckLegality(deckOf([cmd("A")], [card("Derevi")]), pool, "duel"), "banned").ok).toBe(true);
  });

  it("Brawl: farbloser Commander mit Standardländern genau eines Typs", () => {
    const colorless = cmd("Karn", { color_identity: [] });
    const basic = (n: string, ci: string) => card(n, { type_line: `Basic Land — ${n}`, color_identity: [ci] });
    const fill = (rest: LegalityCard[]) => [colorless, ...rest, ...Array.from({ length: 99 - rest.length }, () => card("Wastes", { type_line: "Basic Land" }))];
    const one = fill([basic("Island", "U"), basic("Island", "U")]);
    expect(byKey(checkDeckLegality(one, null, "brawl"), "identity").ok).toBe(true);
    expect(byKey(checkDeckLegality(one, null), "identity").ok).toBe(false);
    expect(byKey(checkDeckLegality(fill([basic("Island", "U"), basic("Swamp", "B")]), null, "brawl"), "identity").ok).toBe(false);
  });

  it("Commander meldet Vorschau-Karten nicht als unerlaubt", () => {
    const r = checkDeckLegality(deckOf([cmd("A")], [card("Neu")]), new Map([["Neu", "not_legal"]]));
    expect(r.legal).toBe(true);
  });
});

describe("60-Karten-Formate", () => {
  const n = (count: number, name: string, o: Partial<LegalityCard> = {}) => Array.from({ length: count }, () => card(name, o));
  const lands = (count: number) => Array.from({ length: count }, forest);

  it("legal: 60 oder mehr Karten, 4 Kopien, kein Commander nötig", () => {
    const r = checkDeckLegality([...n(4, "Bolt"), ...lands(58)], new Map([["Bolt", "legal"]]), "modern", n(15, "Forest", { type_line: "Basic Land — Forest" }));
    expect(r.legal).toBe(true);
    expect(r.checks.some((c) => c.key === "commander" || c.key === "identity")).toBe(false);
  });

  it("zu wenige Karten, zu großes Sideboard", () => {
    const r = checkDeckLegality(lands(59), new Map(), "modern", lands(16));
    expect(byKey(r, "size").detail).toContain("es fehlen 1");
    expect(byKey(r, "side").ok).toBe(false);
  });

  it("4 Kopien zählen über Deck und Sideboard zusammen, Ausnahmen bleiben", () => {
    const rats = { oracle_text: "A deck can have any number of cards named Relentless Rats." };
    const r = checkDeckLegality([...n(3, "Bolt"), ...n(20, "Relentless Rats", rats), ...lands(40)], new Map(), "modern", n(2, "Bolt"));
    expect(byKey(r, "singleton").cards).toEqual(["5× Bolt"]);
  });

  it("Kartenpool und Bannliste gelten auch fürs Sideboard", () => {
    const pool = new Map([["Sol Ring", "banned"], ["Neu", "not_legal"]]);
    const r = checkDeckLegality([...n(1, "Neu"), ...lands(60)], pool, "legacy", n(1, "Sol Ring"));
    expect(byKey(r, "banned").cards).toEqual(["Sol Ring"]);
    expect(byKey(r, "pool").cards).toEqual(["Neu"]);
  });

  it("Vintage: beschränkte Karten nur einmal", () => {
    const pool = new Map([["Black Lotus", "restricted"]]);
    expect(checkDeckLegality([...n(1, "Black Lotus"), ...lands(60)], pool, "vintage").legal).toBe(true);
    expect(byKey(checkDeckLegality([...n(1, "Black Lotus"), ...lands(60)], pool, "vintage", n(1, "Black Lotus")), "restricted").cards).toEqual(["2× Black Lotus"]);
  });

  it("Side Deck eines Commander-Decks bleibt ohne Einfluss", () => {
    expect(checkDeckLegality(deckOf([cmd("A")], []), new Map(), "commander", n(40, "Bolt")).legal).toBe(true);
  });
});
