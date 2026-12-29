import { describe, expect, it } from "vitest";
import { bestColors, buildConstructed, canLead, maxCopies, type PoolCard } from "@/lib/aiDeck";
import { deckFormat } from "@/lib/deckFormats";

const c = (name: string, available: number, o: Partial<PoolCard> = {}): PoolCard => ({
  name, scryfall_id: name, image_url: null, type_line: "Instant", cmc: 1, colors: ["R"], color_identity: ["R"], oracle_text: "", uncommon: false, quantity: available, available, ...o,
});
const sum = (l: { quantity: number }[]) => l.reduce((s, x) => s + x.quantity, 0);

describe("canLead", () => {
  const card = (type_line: string, o = {}) => ({ type_line, oracle_text: "", ...o });
  it("Planeswalker nur in Brawl, sonst mit ausdrücklicher Erlaubnis", () => {
    const pw = card("Legendary Planeswalker — Jace");
    expect(canLead(pw, deckFormat("commander"))).toBe(false);
    expect(canLead(pw, deckFormat("brawl"))).toBe(true);
    expect(canLead({ ...pw, oracle_text: "Teferi can be your commander." }, deckFormat("commander"))).toBe(true);
  });
  it("Pauper Commander: Uncommon-Kreatur, auch nicht legendär", () => {
    expect(canLead(card("Creature — Elf", { uncommon: true }), deckFormat("paupercommander"))).toBe(true);
    expect(canLead(card("Legendary Creature — Elf", { uncommon: false }), deckFormat("paupercommander"))).toBe(false);
  });
});

describe("bestColors", () => {
  it("nimmt das Paar mit den meisten Kopien, höchstens 4 je Karte", () => {
    expect(bestColors([c("Bolt", 4), c("Shock", 1), c("Elf", 4, { color_identity: ["G"] }), c("Opt", 40, { color_identity: ["U"] }), c("Bear", 2, { color_identity: ["G"] })])).toEqual(["R", "G"]);
    expect(bestColors([c("Bolt", 4)])).toEqual(["R"]);
  });
});

describe("buildConstructed", () => {
  it("begrenzt auf Besitz, 4 Kopien und Vintage-Beschränkung", () => {
    expect(maxCopies(c("Bolt", 9))).toBe(4);
    expect(maxCopies(c("Bolt", 2))).toBe(2);
    expect(maxCopies(c("Lotus", 4), "restricted")).toBe(1);
    expect(maxCopies(c("Rats", 9, { oracle_text: "A deck can have any number of cards named Rats." }))).toBe(9);
  });

  it("Kopien zählen über Deck und Sideboard, Erfundenes fällt weg", () => {
    const r = buildConstructed([{ name: "bolt", quantity: 3 }, { name: "Erfunden", quantity: 4 }], [{ name: "Bolt", quantity: 4 }, { name: "Mountain", quantity: 5 }], [c("Bolt", 4)], ["R"]);
    expect(r.cards.find((x) => x.name === "Bolt")?.quantity).toBe(3);
    expect(r.sideboard).toMatchObject([{ name: "Bolt", quantity: 1 }]);
  });

  it("genau 60 Karten, auch wenn die KI zu viel liefert; Sideboard höchstens 15", () => {
    const pool = Array.from({ length: 30 }, (_, i) => c(`K${i}`, 4));
    const all = pool.map((p) => ({ name: p.name, quantity: 4 }));
    const r = buildConstructed(all.slice(0, 20), all.slice(20), pool, ["R"]);
    expect(sum(r.cards)).toBe(60);
    expect(sum(r.sideboard)).toBe(15);
  });

  it("füllt mit Standardländern in den Deckfarben auf, höchstens 27 Länder", () => {
    const pool = [...Array.from({ length: 9 }, (_, i) => c(`R${i}`, 4)), c("Opt", 4, { colors: ["U"], color_identity: ["U"] })];
    const r = buildConstructed(pool.map((p) => ({ name: p.name, quantity: 4 })), [], pool, ["U", "R"]);
    expect(sum(r.cards)).toBe(60);
    expect(r.addedLands).toBe(20);
    const q = (n: string) => r.cards.find((x) => x.name === n)?.quantity ?? 0;
    expect(q("Mountain")).toBeGreaterThan(q("Island"));
    expect(q("Island")).toBeGreaterThan(0);
    expect(buildConstructed([{ name: "R0", quantity: 4 }], [], pool, ["W", "R"]).cards.map((x) => x.name)).toEqual(["R0", "Mountain"]);
    expect(sum(buildConstructed([{ name: "R0", quantity: 4 }], [], pool, ["R"]).cards)).toBe(31);
  });

  it("Standardländer sind unbegrenzt, aber nur in den Deckfarben", () => {
    const r = buildConstructed([{ name: "Mountain", quantity: 20 }, { name: "Forest", quantity: 4 }], [], [c("Bolt", 4)], ["R"]);
    expect(r.cards.map((x) => x.name)).toEqual(["Mountain"]);
  });
});
