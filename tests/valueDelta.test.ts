import { describe, expect, it } from "vitest";
import { restLabel } from "@/lib/valueDelta";

const t = (s: string) => s.replace(/ /g, " ");
describe("restLabel", () => {
  it("nennt entfernte Karten nur, wenn die Anzahl gesunken ist", () => {
    expect(t(restLabel(-0.27, 1200, 1200))).toBe("Rest −0,27 €: Preis- und Bestandsänderungen");
    expect(t(restLabel(-0.27, null, 1200))).toBe("Rest −0,27 €: Preis- und Bestandsänderungen");
    expect(t(restLabel(-4.5, 1200, 1199))).toBe("davon −4,50 € durch entfernte Karten");
  });
  it("neue Karten und Grenzfälle", () => {
    expect(t(restLabel(1.25, 1200, 1201))).toBe("davon +1,25 € durch neue Karten");
    expect(t(restLabel(1.25, null, null))).toBe("davon +1,25 € durch neue Karten (oder erstmals mit Preis)");
    expect(t(restLabel(1.25, 1200, 1200))).toBe("Rest +1,25 €: Preis- und Bestandsänderungen");
    expect(restLabel(0.004, 1, 1)).toBe("keine neuen Karten – nur Preisänderungen");
    expect(restLabel(null)).toBe("inkl. neuer und entfernter Karten");
  });
});

import { historyInRange } from "@/lib/valueDelta";
describe("historyInRange", () => {
  const h = ["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"].map((captured_on) => ({ captured_on }));
  it("beginnt beim Stand am Ende des Vortags (gestern gescannte Karten zählen mit)", () => {
    expect(historyInRange(h, "2026-12-15").map((p) => p.captured_on)).toEqual(["2026-12-14", "2026-12-15", "2026-12-16"]);
  });
  it("kurzer Verlauf: alles Vorhandene, mindestens die letzten zwei", () => {
    expect(historyInRange(h, "2026-01-01")).toEqual(h);
    expect(historyInRange(h, "2026-12-20").map((p) => p.captured_on)).toEqual(["2026-12-15", "2026-12-16"]);
  });
});
