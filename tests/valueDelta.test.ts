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
