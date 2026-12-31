import { describe, expect, it } from "vitest";
import { versionsOf, visibleVersions } from "@/lib/cardVersions";

const card = (id: string, o: Partial<Parameters<typeof versionsOf>[0]> = {}) => ({
  id,
  user_id: "u1",
  name: "Sol Ring",
  set_code: "c13",
  collector_number: "259",
  foil: false,
  ...o,
});

describe("versionsOf", () => {
  it("findet andere Editionen und Foils, sortiert nach Set, Nummer, Foil", () => {
    const a = card("a", { set_code: "ltc", collector_number: "284" });
    const pool = [
      a,
      card("b", { foil: true }),
      card("c"),
      card("d", { set_code: "ltc", collector_number: "30" }),
      card("x", { name: "Mana Crypt" }),
    ];
    expect(versionsOf(a, pool).map((c) => c.id)).toEqual(["c", "b", "d", "a"]);
  });

  it("mischt keine Karten verschiedener Besitzer", () => {
    const a = card("a");
    expect(versionsOf(a, [a, card("b", { user_id: "u2" })])).toEqual([a]);
  });
});

describe("visibleVersions", () => {
  const list = ["1", "2", "3", "4"].map((id) => ({ id }));
  it("kürzt lange Listen, die gezeigte Version bleibt sichtbar", () => {
    expect(visibleVersions(list, "1", 4)).toHaveLength(4);
    expect(visibleVersions(list, "2", 3).map((c) => c.id)).toEqual(["1", "2", "3"]);
    expect(visibleVersions(list, "4", 3).map((c) => c.id)).toEqual(["1", "2", "4"]);
  });
});
