import { describe, expect, it } from "vitest";
import { statusFor, wishlistTradeStatus, type TradeRow } from "@/lib/wishlistTradeStatus";

const ME = "me", NILS = "nils-id", RENE = "rene-id";
const trade = (o: Partial<TradeRow> & { id: string; status: string; partner_id: string; items: TradeRow["items"] }): TradeRow => ({
  i_am_proposer: true,
  partner_email: o.partner_id === NILS ? "nils@web.de" : "rene@web.de",
  resolved_at: null,
  created_at: "2026-11-01",
  ...o,
});

describe("Trade-Status auf der Wunschliste", () => {
  it("ganz abgelehnt, teilweise abgewählt und offen angefragt", () => {
    const map = wishlistTradeStatus(
      [
        trade({ id: "t1", status: "declined", partner_id: NILS, resolved_at: "2026-11-20", items: [{ name: "Sol Ring", from_user_id: NILS }, { name: "Mein Angebot", from_user_id: ME }] }),
        trade({ id: "t2", status: "accepted", partner_id: RENE, resolved_at: "2026-11-25", items: [{ name: "Counterspell", from_user_id: RENE }] }),
        trade({ id: "t3", status: "pending", partner_id: RENE, items: [{ name: "Delver of Secrets // Insectile Aberration", from_user_id: RENE }] }),
      ],
      [{ trade_id: "t2", name: "Rhystic Study", from_user_id: RENE }],
    );
    expect(statusFor(map, "Sol Ring")).toEqual({ requested: [], declined: [{ who: "nils", at: "2026-11-20" }] });
    expect(statusFor(map, "rhystic study")?.declined[0].who).toBe("rene");
    expect(statusFor(map, "Delver of Secrets")?.requested).toEqual(["rene"]);
    // eigene angebotene Karten zählen nicht; vereinbart (noch nicht durchgeführt) gilt als angefragt
    expect(statusFor(map, "Mein Angebot")).toBeUndefined();
    expect(statusFor(map, "Counterspell")?.requested).toEqual(["rene"]);
  });

  it("erneut bei derselben Person angefragt → nicht mehr abgelehnt; Trades anderer zählen nicht", () => {
    const map = wishlistTradeStatus(
      [
        trade({ id: "t1", status: "pending", partner_id: NILS, items: [{ name: "Sol Ring", from_user_id: NILS }] }),
        trade({ id: "t0", status: "declined", partner_id: NILS, resolved_at: "2026-11-10", items: [{ name: "Sol Ring", from_user_id: NILS }] }),
        trade({ id: "t9", status: "declined", partner_id: RENE, i_am_proposer: false, items: [{ name: "Brainstorm", from_user_id: RENE }] }),
        trade({ id: "t8", status: "cancelled", partner_id: RENE, items: [{ name: "Ponder", from_user_id: RENE }] }),
        trade({ id: "t7", status: "completed", partner_id: RENE, items: [{ name: "Opt", from_user_id: RENE }] }),
      ],
      [],
    );
    expect(statusFor(map, "Sol Ring")).toEqual({ requested: ["nils"], declined: [] });
    expect(statusFor(map, "Brainstorm")).toBeUndefined();
    expect(statusFor(map, "Ponder")).toBeUndefined();
    expect(statusFor(map, "Opt")).toBeUndefined();
  });
});
