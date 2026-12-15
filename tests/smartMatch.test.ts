import { describe, expect, it } from "vitest";
import { candidates, preselect, rankFriends, selectionBasket, selectionSums, smartMatch, unitValue, type MatchCard } from "@/lib/smartMatch";

let n = 0;
const card = (name: string, price: number, extra: Partial<MatchCard> = {}): MatchCard => ({
  id: `c${++n}`,
  name,
  foil: false,
  quantity: 1,
  price_eur: price,
  price_eur_foil: null,
  ...extra,
});
const wish = (...names: string[]) => names.map((name) => ({ name }));
const unit = (key: string, value: number, forTrade = true) => ({ key, value, forTrade });

describe("unitValue", () => {
  it("nimmt bei Foil den Foil-Preis, sonst den normalen", () => {
    expect(unitValue({ foil: true, price_eur: 2, price_eur_foil: 5 })).toBe(5);
    expect(unitValue({ foil: false, price_eur: 2, price_eur_foil: 5 })).toBe(2);
    expect(unitValue({ foil: true, price_eur: 2, price_eur_foil: null })).toBe(2);
    expect(unitValue({ foil: false, price_eur: null, price_eur_foil: null })).toBe(0);
  });
});

describe("candidates", () => {
  it("findet nur Karten von der Wunschliste (Vorderseite zählt)", () => {
    const cards = [card("Sol Ring", 2), card("Delver of Secrets // Insectile Aberration", 1), card("Forest", 0.1)];
    const r = candidates("get", cards, wish("sol ring", "Delver of Secrets"), "Mara");
    expect(r.list.map((c) => c.card.name).sort()).toEqual(["Delver of Secrets // Insectile Aberration", "Sol Ring"]);
  });

  it("schlägt nichts aus Decks oder Side Decks vor und zählt diese Treffer", () => {
    const cards = [card("Sol Ring", 2, { inDecks: 1 }), card("Mana Crypt", 100, { quantity: 2, inDecks: 1 })];
    const r = candidates("give", cards, wish("Sol Ring", "Mana Crypt"), "Mara");
    expect(r.list.map((c) => c.card.name)).toEqual(["Mana Crypt"]);
    expect(r.skipped).toBe(1);
  });

  it("je Wunscheintrag ein Exemplar, Tauschkarten und gewünschter Druck zuerst", () => {
    const a = card("Arcane Signet", 1, { scryfall_id: "p1" });
    const b = card("Arcane Signet", 3, { scryfall_id: "p2", for_trade: true, quantity: 3 });
    const one = candidates("get", [a, b], wish("Arcane Signet"), "Mara");
    expect(one.list).toHaveLength(1);
    expect(one.list[0].card).toBe(b);
    const two = candidates("get", [a, b], [{ name: "Arcane Signet" }, { name: "Arcane Signet" }], "Mara");
    expect(two.list.map((c) => c.card)).toEqual([b, b]);
    const print = candidates("get", [card("X", 1, { scryfall_id: "p1" }), card("X", 1, { scryfall_id: "p2" })], [{ name: "X", scryfall_id: "p2" }], "Mara");
    expect(print.list[0].card.scryfall_id).toBe("p2");
  });

  it("sortiert Tauschkarten vor freien Karten", () => {
    const r = candidates("get", [card("Teuer", 40), card("Tausch", 2, { for_trade: true })], wish("Teuer", "Tausch"), "Mara");
    expect(r.list.map((c) => c.card.name)).toEqual(["Tausch", "Teuer"]);
  });

  it("begründet im Klartext", () => {
    const get = candidates("get", [card("A", 1, { for_trade: true }), card("B", 1)], wish("A", "B"), "Mara").list;
    expect(get[0].why).toBe("Steht auf deiner Wunschliste");
    expect(get[0].avail.text).toBe("Mara bietet sie zum Tausch an");
    expect(get[1].avail.text).toBe("Nicht zum Tausch angeboten – nur auf Nachfrage");
    const give = candidates("give", [card("A", 1)], wish("A"), "Lukas").list;
    expect(give[0].why).toBe("Steht auf Lukas’ Wunschliste");
    expect(give[0].avail.text).toBe("Nicht zum Tausch angeboten – steckt aber in keinem Deck");
  });
});

describe("preselect", () => {
  const sums = (sel: string[], get: ReturnType<typeof unit>[], give: ReturnType<typeof unit>[]) => {
    const s = new Set(sel);
    const sum = (l: typeof get) => l.filter((u) => s.has(u.key)).reduce((a, u) => a + u.value, 0);
    return { g: sum(get), v: sum(give) };
  };

  it("füllt die leichtere Seite auf, bis es ausgeglichen ist", () => {
    const get = [unit("g1", 10)];
    const give = [unit("v1", 3), unit("v2", 3), unit("v3", 3), unit("v4", 5)];
    const { g, v } = sums(preselect(get, give), get, give);
    expect(g).toBe(10);
    expect(Math.abs(g - v)).toBeLessThanOrEqual(1);
  });

  it("lässt eine zu teure Karte weg", () => {
    const get = [unit("drain", 41), unit("will", 16.5), unit("rollick", 14.2), unit("signet", 3.8)];
    const give = [unit("hoof", 32), unit("mox", 18.3), unit("library", 3.8)];
    const sel = preselect(get, give);
    const { g, v } = sums(sel, get, give);
    expect(Math.abs(g - v)).toBeLessThan(5);
    expect(g + v).toBeGreaterThan(80);
  });

  it("nimmt weitere ausgeglichene Paare aus Tauschkarten dazu", () => {
    const get = [unit("g1", 10), unit("g2", 4)];
    const give = [unit("v1", 10), unit("v2", 4)];
    expect(preselect(get, give).sort()).toEqual(["g1", "g2", "v1", "v2"]);
  });

  it("gleicht zuerst mit Tauschkarten aus, freie Karten nur bei Bedarf", () => {
    const get = [unit("g1", 10)];
    const give = [unit("frei", 10, false), unit("tausch", 9.5)];
    expect(preselect(get, give)).toEqual(["g1", "tausch"]);
  });

  it("nimmt lieber mehrere Tauschkarten als eine teure freie Karte", () => {
    const get = [unit("tithe", 23.9), unit("rollick", 14.2), unit("sentinel", 9), unit("drain", 41, false), unit("will", 16.5, false), unit("signet", 3.8, false)];
    const give = [unit("hoof", 32), unit("mox", 18.3), unit("library", 3.8, false)];
    const sel = preselect(get, give);
    expect(sel).toContain("tithe");
    expect(sel).not.toContain("drain");
    const { g, v } = sums(sel, get, give);
    expect(Math.abs(g - v)).toBeLessThan(5);
  });

  it("bleibt bei vielen Kandidaten schnell", () => {
    const get = Array.from({ length: 30 }, (_, i) => unit(`g${i}`, 1 + i * 1.7, i % 2 === 0));
    const give = Array.from({ length: 30 }, (_, i) => unit(`v${i}`, 2 + i * 1.3, i % 3 === 0));
    const t = Date.now();
    expect(preselect(get, give).length).toBeGreaterThan(1);
    expect(Date.now() - t).toBeLessThan(1500);
  });

  it("ohne Treffer auf einer Seite keine Vorauswahl", () => {
    expect(preselect([unit("g1", 5)], [])).toEqual([]);
    expect(preselect([], [unit("v1", 5)])).toEqual([]);
  });
});

describe("smartMatch", () => {
  it("baut beide Seiten und eine ausgeglichene Vorauswahl", () => {
    const mine = [card("Craterhoof Behemoth", 32, { for_trade: true }), card("Chrome Mox", 18, { for_trade: true }), card("Sol Ring", 2, { inDecks: 1 })];
    const theirs = [card("Smothering Tithe", 24, { for_trade: true }), card("Jeska's Will", 26), card("Mana Drain", 80)];
    const s = smartMatch({
      friendName: "Lukas",
      mine,
      theirs,
      myWishes: wish("Smothering Tithe", "Jeska's Will", "Mana Drain"),
      theirWishes: wish("Craterhoof Behemoth", "Chrome Mox", "Sol Ring"),
    });
    expect(s.get).toHaveLength(3);
    expect(s.give).toHaveLength(2);
    expect(s.skippedGive).toBe(1);
    const sum = selectionSums(s, s.selected);
    expect(Math.abs(sum.get - sum.give)).toBeLessThan(5);
    expect(s.selected.some((k) => s.get.find((c) => c.key === k)?.card.name === "Mana Drain")).toBe(false);
  });
});

describe("selectionBasket", () => {
  it("fasst Exemplare je Sammlungseintrag zusammen", () => {
    const b = card("Arcane Signet", 3, { quantity: 3 });
    const list = candidates("get", [b], [{ name: "Arcane Signet" }, { name: "Arcane Signet" }], "Mara").list;
    expect(selectionBasket(list, list.map((c) => c.key))).toEqual([{ card: b, qty: 2 }]);
    expect(selectionBasket(list, [])).toEqual([]);
  });
});

describe("rankFriends", () => {
  it("beidseitige Treffer zuerst, dann nach Wert", () => {
    const s = (get: number, give: number) => smartMatch({
      friendName: "X",
      mine: give ? [card("Gib", give, { for_trade: true })] : [],
      theirs: get ? [card("Krieg", get, { for_trade: true })] : [],
      myWishes: wish("Krieg"),
      theirWishes: wish("Gib"),
    });
    const rows = [
      { id: "einseitig", suggestion: s(50, 0) },
      { id: "klein", suggestion: s(2, 2) },
      { id: "gross", suggestion: s(20, 20) },
    ];
    expect(rankFriends(rows).map((r) => r.id)).toEqual(["gross", "klein", "einseitig"]);
  });
});
