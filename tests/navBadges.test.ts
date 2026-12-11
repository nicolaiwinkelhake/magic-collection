import { describe, expect, it } from "vitest";
import { tradesAwaitingMe } from "@/lib/navBadges";

describe("tradesAwaitingMe", () => {
  it("zählt offene Trades, bei denen ich als Nächstes zustimmen muss", () => {
    const me = "me";
    const rows = [
      { status: "pending", partner_id: me, awaiting_id: null }, // neues Angebot an mich
      { status: "pending", partner_id: "x", awaiting_id: me }, // Gegenvorschlag an mich
      { status: "pending", partner_id: me, awaiting_id: "x" }, // wartet auf den anderen
      { status: "accepted", partner_id: me, awaiting_id: null },
    ];
    expect(tradesAwaitingMe(rows, me)).toBe(2);
  });
});
