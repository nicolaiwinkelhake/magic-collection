import { describe, expect, it } from "vitest";
import {
  berlinToIso,
  buildPreparation,
  canRemoveParticipant,
  cardCount,
  formatEventDay,
  formatEventTime,
  isoToBerlin,
  nextSaturday,
  relativeDay,
  splitEvents,
  type EventTrade,
} from "@/lib/events";

describe("Datum und Zeit", () => {
  it("rechnet deutsche Zeit in UTC um (Winter/Sommer)", () => {
    expect(berlinToIso("2026-12-19", "09:00")).toBe("2026-12-19T08:00:00.000Z");
    expect(berlinToIso("2026-07-04", "09:00")).toBe("2026-07-04T07:00:00.000Z");
    expect(isoToBerlin("2026-12-19T08:00:00.000Z")).toEqual({ date: "2026-12-19", time: "09:00" });
  });
  it("formatiert Tag und Uhrzeit", () => {
    expect(formatEventDay("2026-12-19T08:00:00Z")).toBe("Samstag, 19. Dezember");
    expect(formatEventTime("2026-12-19T08:00:00Z")).toBe("9:00 Uhr");
  });
  it("nächster Samstag", () => {
    expect(nextSaturday(new Date("2026-12-15T10:00:00Z"))).toBe("2026-12-19");
    expect(nextSaturday(new Date("2026-12-19T10:00:00Z"))).toBe("2026-12-26");
  });
  it("relativer Tag", () => {
    const now = new Date("2026-12-15T22:30:00Z"); // 23:30 in Berlin
    expect(relativeDay("2026-12-19T08:00:00Z", now)).toBe("in 4 Tagen");
    expect(relativeDay("2026-12-15T08:00:00Z", now)).toBe("Heute");
    expect(relativeDay("2026-12-16T08:00:00Z", now)).toBe("Morgen");
  });
  it("Termin bleibt bis Tagesende kommend", () => {
    const now = new Date("2026-12-19T20:00:00Z");
    const { upcoming, past } = splitEvents(
      [{ starts_at: "2026-12-19T08:00:00Z" }, { starts_at: "2026-12-18T08:00:00Z" }, { starts_at: "2027-01-02T08:00:00Z" }],
      now,
    );
    expect(upcoming.map((e) => e.starts_at)).toEqual(["2026-12-19T08:00:00Z", "2027-01-02T08:00:00Z"]);
    expect(past).toHaveLength(1);
  });
});

describe("Teilnehmer", () => {
  it("entfernen: sich selbst, Ersteller, wer hinzugefügt hat", () => {
    const p = { user_id: "x", email: "x@a", added_by: "y" };
    expect(canRemoveParticipant({ created_by: "c" }, p, "x")).toBe(true);
    expect(canRemoveParticipant({ created_by: "c" }, p, "c")).toBe(true);
    expect(canRemoveParticipant({ created_by: "c" }, p, "y")).toBe(true);
    expect(canRemoveParticipant({ created_by: "c" }, p, "z")).toBe(false);
  });
});

describe("Vorbereitung", () => {
  const item = (id: string, from: string, price: number, quantity = 1) => ({
    id, name: id, image_url: null, foil: false, quantity, price, from_user_id: from, scryfall_id: null,
  });
  const trades: EventTrade[] = [
    { id: "t1", name: null, proposer_id: "me", partner_id: "mara", proposer_email: "me@x", partner_email: "mara@x",
      items: [item("Sol Ring", "me", 2), item("Rhystic Study", "mara", 30)] },
    { id: "t2", name: "Tausch", proposer_id: "tom", partner_id: "me", proposer_email: "tom@x", partner_email: "me@x",
      items: [item("Arcane Signet", "me", 1, 2), item("Cyclonic Rift", "tom", 25)] },
    { id: "t3", name: null, proposer_id: "tom", partner_id: "mara", proposer_email: "tom@x", partner_email: "mara@x",
      items: [item("Swords", "tom", 3)] },
  ];
  it("trennt eigene und fremde Trades, ich immer als a", () => {
    const p = buildPreparation(trades, "me");
    expect(p.mine.map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(p.mine[1].a.id).toBe("me");
    expect(p.mine[1].b.name).toBe("tom");
    expect(p.mine[1].aValue).toBe(2);
    expect(p.others.map((t) => t.id)).toEqual(["t3"]);
  });
  it("Mitbringen und Bekommen über alle Trades", () => {
    const p = buildPreparation(trades, "me");
    expect(p.bring.map((i) => `${i.name}→${i.to}`)).toEqual(["Arcane Signet→tom", "Sol Ring→mara"]);
    expect(p.receive.map((i) => `${i.name}←${i.from}`)).toEqual(["Cyclonic Rift←tom", "Rhystic Study←mara"]);
    expect(cardCount(p.bring)).toBe("3 Karten");
  });
});
