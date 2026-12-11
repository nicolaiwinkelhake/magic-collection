import { describe, expect, it } from "vitest";
import { defaultBucket, groupTrades, tradeBucket } from "@/lib/tradeGroups";

describe("tradeGroups", () => {
  const me = "me";
  it("ordnet Trades nach dem nächsten Schritt", () => {
    expect(tradeBucket({ status: "pending", partner_id: me }, me)).toBe("me");
    expect(tradeBucket({ status: "pending", partner_id: me, awaiting_id: "x" }, me)).toBe("partner");
    expect(tradeBucket({ status: "pending", partner_id: "x", awaiting_id: me }, me)).toBe("me");
    expect(tradeBucket({ status: "accepted", partner_id: "x" }, me)).toBe("agreed");
    expect(tradeBucket({ status: "declined", partner_id: "x" }, me)).toBe("done");
    expect(tradeBucket({ status: "completed", partner_id: me }, me)).toBe("done");
  });
  it("wählt den sinnvollsten Start-Reiter", () => {
    const g = groupTrades([{ status: "pending", partner_id: "x" }, { status: "accepted", partner_id: "x" }], me);
    expect(g.partner).toHaveLength(1);
    expect(defaultBucket(g)).toBe("agreed");
    expect(defaultBucket(groupTrades([], me))).toBe("done");
  });
});
