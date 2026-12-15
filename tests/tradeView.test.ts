import { describe, expect, it } from "vitest";
import { availability, balance, canEditStage, changeLines, genitive, isFree, isFresh, pickOrder, removedByOther, stepIndex, tradeStage } from "@/lib/tradeView";

const ME = "me";
const OTHER = "other";

describe("tradeStage", () => {
  it("unterscheidet, wer dran ist", () => {
    expect(tradeStage(null, ME)).toBe("new");
    expect(tradeStage({ status: "pending", partner_id: ME }, ME)).toBe("mine");
    expect(tradeStage({ status: "pending", partner_id: ME, awaiting_id: OTHER }, ME)).toBe("theirs");
    expect(tradeStage({ status: "accepted", partner_id: ME }, ME)).toBe("agreed");
    expect(tradeStage({ status: "completed", partner_id: ME }, ME)).toBe("done");
    expect(tradeStage({ status: "declined", partner_id: ME }, ME)).toBe("ended");
  });
  it("ändern nur bis zur Vereinbarung", () => {
    expect(canEditStage("theirs")).toBe(true);
    expect(canEditStage("agreed")).toBe(false);
    expect(stepIndex("agreed")).toBe(2);
    expect(stepIndex("ended")).toBe(-1);
  });
});

describe("changeLines / isFresh / removedByOther", () => {
  const change = {
    by: OTHER,
    added: [{ name: "Cyclonic Rift", from_user_id: OTHER, scryfall_id: "a", quantity: 1 }],
    removed: [{ name: "Swords to Plowshares", from_user_id: ME, scryfall_id: "b", quantity: 2, foil: true }],
  };
  it("zeigt nur Änderungen der anderen Seite", () => {
    expect(changeLines(change, ME)).toEqual([
      { kind: "add", text: "+ Cyclonic Rift (du bekommst)" },
      { kind: "remove", text: "− 2× Swords to Plowshares (Foil) (du gibst)" },
    ]);
    expect(changeLines({ ...change, by: ME }, ME)).toEqual([]);
    expect(changeLines(null, ME)).toEqual([]);
  });
  it("markiert neue Karten über Druck, Foil und Besitzer", () => {
    expect(isFresh({ scryfall_id: "a", from_user_id: OTHER }, change, ME)).toBe(true);
    expect(isFresh({ scryfall_id: "a", from_user_id: OTHER, foil: true }, change, ME)).toBe(false);
    expect(isFresh({ scryfall_id: "a", from_user_id: OTHER }, { ...change, by: ME }, ME)).toBe(false);
  });
  it("entfernte Karten verschwinden, sobald sie wieder drin sind", () => {
    expect(removedByOther(change, ME, [])).toHaveLength(1);
    expect(removedByOther(change, ME, [{ scryfall_id: "b", foil: true, from_user_id: ME }])).toHaveLength(0);
  });
});

describe("availability", () => {
  it("spricht statt Kürzeln", () => {
    expect(availability({ for_trade: true }, "Lukas")).toEqual({ text: "Lukas bietet sie zum Tausch an", tone: "ok" });
    expect(availability({ for_trade: false }, "Lukas").tone).toBe("ask");
    expect(availability({ for_trade: true }, null).text).toBe("Du bietest sie zum Tausch an");
    expect(availability({ for_trade: true, inDecks: 1, quantity: 1 }, null).tone).toBe("warn");
    expect(availability({ for_trade: true, inDecks: 1, quantity: 2 }, "Mara").tone).toBe("ok");
  });
});

describe("pickOrder", () => {
  const cards = [
    { id: "1", name: "Zebra", for_trade: false, quantity: 1 },
    { id: "2", name: "Alpha", for_trade: true, quantity: 1 },
    { id: "3", name: "Wunsch", for_trade: false, quantity: 1 },
    { id: "4", name: "Deck", for_trade: true, quantity: 1, inDecks: 1 },
  ];
  it("Wünsche zuerst, dann angebotene, Deck-Karten nur auf Wunsch", () => {
    const wanted = (c: { name: string }) => c.name === "Wunsch";
    expect(pickOrder(cards, wanted).map((c) => c.id)).toEqual(["3", "2", "1"]);
    expect(pickOrder(cards, wanted, true).map((c) => c.id)).toEqual(["3", "2", "1", "4"]);
  });
  it("keepOrder behält die Reihenfolge innerhalb der Ränge", () => {
    const more = [...cards, { id: "5", name: "Beta", for_trade: true, quantity: 1 }];
    const ordered = [more[4], more[1], more[0], more[2]];
    expect(pickOrder(ordered, () => false, false, true).map((c) => c.id)).toEqual(["5", "2", "1", "3"]);
    expect(isFree(more[3])).toBe(false);
  });
});

describe("balance / genitive", () => {
  it("rechnet aus Sicht des Nutzers", () => {
    expect(balance(52.3, 47)).toEqual({ diff: 5.3, fair: false, getPct: 53 });
    expect(balance(0, 0).getPct).toBe(50);
    expect(balance(10, 9.5).fair).toBe(true);
  });
  it("bildet den Genitiv", () => {
    expect(genitive("Lukas")).toBe("Lukas’");
    expect(genitive("Mara")).toBe("Maras");
  });
});
