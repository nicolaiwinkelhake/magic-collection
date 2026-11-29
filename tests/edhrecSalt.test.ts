import { describe, expect, it } from "vitest";
import { deckSaltLevel, parseSaltList, saltLevel } from "@/lib/edhrecSalt";

describe("EDHREC-Salt", () => {
  it("liest Namen und Salt, rundet und begrenzt auf 0–4", () => {
    const list = parseSaltList({
      container: { json_dict: { cardlists: [{ cardviews: [
        { name: "Stasis", salt: 3.0572 },
        { name: "Sol Ring", salt: 1.5939 },
        { name: "Sol Ring", salt: 9 },
        { name: "Kaputt", salt: "x" },
        { name: "Zu viel", salt: 5 },
      ] }] } },
    });
    expect(list).toEqual([
      { name: "Stasis", salt: 3.06 },
      { name: "Sol Ring", salt: 1.59 },
      { name: "Zu viel", salt: 4 },
    ]);
    expect(parseSaltList(null)).toEqual([]);
  });
  it("Einordnung für Karte und Deck", () => {
    expect(saltLevel(2.5).tone).toBe("high");
    expect(saltLevel(1.3).tone).toBe("mid");
    expect(saltLevel(0.4).tone).toBe("low");
    expect(deckSaltLevel(50).tone).toBe("high");
    expect(deckSaltLevel(20).tone).toBe("low");
  });
});
