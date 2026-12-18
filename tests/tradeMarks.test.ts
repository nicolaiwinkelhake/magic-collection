import { describe, expect, it } from "vitest";
import { buildTradeMarkIndex, competingFor, competingTrades, freeByPrint, isHandled, markFor, ownedByPrint, shortage, stockByPrint, stockFor, type MarkTradeRow } from "@/lib/tradeMarks";

const ME = "me", NILS = "nils-id", RENE = "rene-id";
const t = (o: Partial<MarkTradeRow> & { id: string; status: string; partner_id: string; items: MarkTradeRow["items"] }): MarkTradeRow => ({
  i_am_proposer: true,
  proposer_id: ME,
  proposer_email: "me@x.de",
  partner_email: o.partner_id === NILS ? "nils@web.de" : "rene@web.de",
  created_at: "2026-12-01",
  resolved_at: null,
  ...o,
});
const card = (user_id: string, name: string, quantity = 1) => ({ user_id, name, scryfall_id: "s1", foil: false, quantity });

describe("Trade-Markierungen in der geteilten Sammlung", () => {
  it("Stempel nur beim angefragten Besitzer, Chip bei den anderen", () => {
    const idx = buildTradeMarkIndex([t({ id: "a", status: "pending", partner_id: NILS, items: [{ name: "Sol Ring", from_user_id: NILS }] })], []);
    const atNils = markFor(idx, card(NILS, "Sol Ring"), undefined, false);
    expect(atNils.stamp).toBe("requested");
    expect(atNils.elsewhere).toEqual([]);
    const atRene = markFor(idx, card(RENE, "sol ring"), undefined, false);
    expect(atRene.stamp).toBeNull();
    expect(atRene.elsewhere).toEqual(["nils"]);
    expect(isHandled(atRene)).toBe(true);
  });

  it("vereinbart schlägt angefragt; eigene Karten zählen nicht", () => {
    const idx = buildTradeMarkIndex(
      [
        t({ id: "a", status: "pending", partner_id: NILS, items: [{ name: "Sol Ring", from_user_id: NILS }, { name: "Mein Angebot", from_user_id: ME }] }),
        t({ id: "b", status: "accepted", partner_id: NILS, resolved_at: "2026-12-05", items: [{ name: "Sol Ring", from_user_id: NILS }] }),
      ],
      [],
    );
    expect(markFor(idx, card(NILS, "Sol Ring"), undefined, false)).toMatchObject({ stamp: "agreed", tradeId: "b", at: "2026-12-05" });
    expect(markFor(idx, card(NILS, "Mein Angebot"), undefined, false).stamp).toBeNull();
  });

  it("Trade, den der Freund mir vorgeschlagen hat, zählt auch", () => {
    const idx = buildTradeMarkIndex(
      [t({ id: "a", status: "pending", i_am_proposer: false, proposer_id: RENE, proposer_email: "rene@web.de", partner_id: ME, partner_email: "me@x.de", items: [{ name: "Counterspell", from_user_id: RENE }] })],
      [],
    );
    expect(markFor(idx, card(RENE, "Counterspell"), undefined, false).stamp).toBe("requested");
  });

  it("abgelehnt (ganz oder abgewählt) bis zur erneuten Anfrage", () => {
    const declined = t({ id: "d", status: "declined", partner_id: NILS, resolved_at: "2026-12-03", items: [{ name: "Sol Ring", from_user_id: NILS }] });
    const partial = t({ id: "p", status: "accepted", partner_id: RENE, resolved_at: "2026-12-04", items: [{ name: "Brainstorm", from_user_id: RENE }] });
    let idx = buildTradeMarkIndex([declined, partial], [{ trade_id: "p", name: "Ponder", from_user_id: RENE }]);
    expect(markFor(idx, card(NILS, "Sol Ring"), undefined, false)).toMatchObject({ stamp: "declined", at: "2026-12-03" });
    expect(markFor(idx, card(RENE, "Ponder"), undefined, false).stamp).toBe("declined");
    expect(isHandled(markFor(idx, card(NILS, "Sol Ring"), undefined, false))).toBe(false);
    idx = buildTradeMarkIndex([declined, t({ id: "n", status: "pending", partner_id: NILS, items: [{ name: "Sol Ring", from_user_id: NILS }] })], []);
    expect(markFor(idx, card(NILS, "Sol Ring"), undefined, false).stamp).toBe("requested");
  });

  it("vergeben: alle Exemplare mit jemand anderem vereinbart", () => {
    const idx = buildTradeMarkIndex([t({ id: "a", status: "pending", partner_id: NILS, items: [{ name: "Sol Ring", from_user_id: NILS }] })], []);
    const cards = [card(NILS, "Sol Ring", 2)];
    const one = freeByPrint(cards, [{ scryfall_id: "s1", foil: false, quantity: 1, mine: false }]);
    expect(markFor(idx, cards[0], one.get("s1|0"), true)).toMatchObject({ stamp: "requested", free: 1 });
    const none = freeByPrint(cards, [{ scryfall_id: "s1", foil: false, quantity: 2, mine: false }]);
    const m = markFor(idx, cards[0], none.get("s1|0"), true);
    expect(m).toMatchObject({ stamp: "taken", free: 0 });
    expect(m.tradeId).toBeUndefined();
  });
});

describe("Konkurrierende Anfragen für den Besitzer", () => {
  it("listet andere offene und vereinbarte Trades mit derselben Karte", () => {
    const trades = [
      t({ id: "cur", status: "pending", i_am_proposer: false, proposer_id: NILS, proposer_email: "nils@web.de", partner_id: ME, items: [{ name: "Sol Ring", from_user_id: ME, scryfall_id: "s1", foil: false }] }),
      t({ id: "o1", status: "pending", i_am_proposer: false, proposer_id: RENE, proposer_email: "rene@web.de", partner_id: ME, items: [{ name: "Sol Ring", from_user_id: ME, scryfall_id: "s1", foil: false }] }),
      t({ id: "o2", status: "accepted", partner_id: "jo-id", partner_email: "jo@x.de", items: [{ name: "Sol Ring", from_user_id: ME, scryfall_id: "s1", foil: false }] }),
      t({ id: "o3", status: "declined", partner_id: "x", partner_email: "x@x.de", items: [{ name: "Sol Ring", from_user_id: ME, scryfall_id: "s1", foil: false }] }),
      t({ id: "o4", status: "pending", partner_id: "y", partner_email: "y@x.de", items: [{ name: "Sol Ring", from_user_id: ME, scryfall_id: "s1", foil: true }] }),
    ];
    const map = competingTrades(trades, ME, "cur");
    expect(competingFor(map, { scryfall_id: "s1", foil: false })).toEqual({ requested: ["rene"], agreed: ["jo"], ours: [] });
    expect(competingFor(map, { scryfall_id: "s1", foil: true })).toEqual({ requested: ["y"], agreed: [], ours: [] });
  });

  it("weiterer Trade mit demselben Partner: als „euer Trade“ statt „schon mit … vereinbart“", () => {
    const sol = [{ name: "Sol Ring", from_user_id: ME, scryfall_id: "s1", foil: false }];
    const trades = [
      t({ id: "cur", status: "accepted", partner_id: NILS, items: sol }),
      t({ id: "buff", name: "buff", status: "accepted", partner_id: NILS, items: sol }),
      t({ id: "alt", status: "pending", partner_id: NILS, created_at: "2026-12-05T12:00:00Z", items: sol }),
      t({ id: "rene", status: "accepted", partner_id: RENE, items: sol }),
    ];
    expect(competingFor(competingTrades(trades, ME, "cur"), { scryfall_id: "s1", foil: false })).toEqual({
      requested: [],
      agreed: ["rene"],
      ours: [
        { label: "„buff“", agreed: true },
        { label: "vom 05.12.2026", agreed: false },
      ],
    });
  });
});

describe("Überbuchte Karten (Bestand gegen alle Vereinbarungen)", () => {
  const mine = (q = 1) => ({ name: "Laughing Mad", from_user_id: ME, scryfall_id: "lm", foil: false, quantity: q });
  const lm = { scryfall_id: "lm", foil: false };

  it("1 Exemplar in zwei vereinbarten Trades → überbucht; offener Trade nicht mehr frei", () => {
    const trades = [
      t({ id: "a", status: "accepted", partner_id: RENE, items: [mine()] }),
      t({ id: "b", status: "accepted", partner_id: RENE, items: [mine()] }),
      t({ id: "c", status: "pending", partner_id: NILS, items: [mine()] }),
    ];
    const stock = stockByPrint(trades, ME, ownedByPrint([{ scryfall_id: "lm", foil: false, quantity: 1 }]));
    expect(stockFor(stock, lm)).toEqual({ owned: 1, bound: 2 });
    expect(shortage(stockFor(stock, lm), "accepted", 1)).toEqual({ owned: 1, bound: 2 });
    expect(shortage(stockFor(stock, lm), "pending", 1)).not.toBeNull();
  });

  it("genug Exemplare → kein Engpass, auch wenn die Karte in mehreren Trades steckt", () => {
    const trades = [
      t({ id: "a", status: "accepted", partner_id: RENE, items: [mine()] }),
      t({ id: "b", status: "accepted", partner_id: NILS, items: [mine()] }),
      t({ id: "c", status: "pending", partner_id: NILS, items: [mine()] }),
    ];
    const stock = stockByPrint(trades, ME, ownedByPrint([{ scryfall_id: "lm", foil: false, quantity: 2 }, { scryfall_id: "lm", foil: false, quantity: 1 }]));
    expect(shortage(stockFor(stock, lm), "accepted", 1)).toBeNull();
    expect(shortage(stockFor(stock, lm), "pending", 1)).toBeNull();
    expect(shortage(stockFor(stock, lm), "pending", 2)).not.toBeNull();
  });

  it("Foil und nicht-Foil getrennt; abgeschlossene Trades zählen nicht", () => {
    const trades = [
      t({ id: "a", status: "completed", partner_id: RENE, items: [mine()] }),
      t({ id: "b", status: "accepted", partner_id: RENE, items: [{ ...mine(), foil: true }] }),
    ];
    const stock = stockByPrint(trades, ME, ownedByPrint([{ scryfall_id: "lm", foil: false, quantity: 1 }]));
    expect(stockFor(stock, lm)).toBeUndefined();
    expect(shortage(stockFor(stock, { scryfall_id: "lm", foil: true }), "accepted", 1)).toEqual({ owned: 0, bound: 1 });
  });
});
