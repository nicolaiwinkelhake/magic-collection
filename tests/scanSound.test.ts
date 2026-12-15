import { describe, expect, it } from "vitest";
import { toneForPrice, toneRank } from "@/lib/scanSound";

describe("Scanner-Ton nach Kartenwert", () => {
  const p = (eur: number | null, eurFoil: number | null = null) => ({ eur, eurFoil });
  it("Stufen: unter 1 €, ab 1 €, ab 5 €", () => {
    expect(toneForPrice(p(0.14), false)).toBe("normal");
    expect(toneForPrice(p(0.99), false)).toBe("normal");
    expect(toneForPrice(p(1), false)).toBe("gut");
    expect(toneForPrice(p(4.99), false)).toBe("gut");
    expect(toneForPrice(p(5), false)).toBe("super");
  });
  it("Foil zählt mit dem Foil-Preis, sonst der normale", () => {
    expect(toneForPrice(p(0.5, 6), true)).toBe("super");
    expect(toneForPrice(p(0.5, 6), false)).toBe("normal");
    expect(toneForPrice(p(2, null), true)).toBe("gut");
    expect(toneForPrice(p(null, 1.5), false)).toBe("gut");
  });
  it("ohne Preis der normale Ton", () => {
    expect(toneForPrice(p(null), false)).toBe("normal");
    expect(toneForPrice(null, true)).toBe("normal");
  });
  it("ein späterer Preis wertet nur auf", () => {
    expect(toneRank("super")).toBeGreaterThan(toneRank("gut"));
    expect(toneRank("gut")).toBeGreaterThan(toneRank("normal"));
    expect(toneRank("normal")).toBeGreaterThan(toneRank("fehler"));
  });
});
