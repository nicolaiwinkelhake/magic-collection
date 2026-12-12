import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS } from "@/lib/cardFilters";
import { applySaved, sameSearch, toStored } from "@/lib/savedSearches";

describe("gespeicherte Suchen", () => {
  it("vergleicht ohne Standard- und Leerwerte", () => {
    expect(sameSearch(DEFAULT_FILTERS, { ...DEFAULT_FILTERS, types: [], cmc: [], forTrade: false, colorMode: "exact" })).toBe(true);
    expect(sameSearch({ ...DEFAULT_FILTERS, colors: ["R", "B"] }, { ...DEFAULT_FILTERS, colors: ["B", "R"], colorMode: "contains" })).toBe(true);
    expect(sameSearch({ ...DEFAULT_FILTERS, colors: ["R"] }, { ...DEFAULT_FILTERS, colors: ["R"], colorMode: "exact" })).toBe(false);
    expect(sameSearch(DEFAULT_FILTERS, { ...DEFAULT_FILTERS, sort: "price" })).toBe(false);
    expect(sameSearch(DEFAULT_FILTERS, { ...DEFAULT_FILTERS, search: "  " })).toBe(true);
    expect(sameSearch(DEFAULT_FILTERS, { ...DEFAULT_FILTERS, group: "set" })).toBe(true);
  });
  it("ignoriert leere Bedingungen und Regel-IDs", () => {
    const a = { ...DEFAULT_FILTERS, advanced: { all: [{ id: "x", field: "price" as const, op: "gt" as const, value: 5 }, { id: "y", field: "name" as const, op: "contains" as const, value: "" }], any: [] } };
    const b = { ...DEFAULT_FILTERS, advanced: { all: [{ id: "z", field: "price" as const, op: "gt" as const, value: 5 }], any: [] } };
    expect(sameSearch(a, b)).toBe(true);
    expect(sameSearch(DEFAULT_FILTERS, { ...DEFAULT_FILTERS, advanced: { all: [{ id: "y", field: "name", op: "contains", value: "" }], any: [] } })).toBe(true);
    expect(toStored(a).advanced?.all).toHaveLength(1);
    expect(toStored({ ...DEFAULT_FILTERS, advanced: { all: [], any: [] } }).advanced).toBeUndefined();
  });
  it("ergänzt beim Anwenden fehlende Felder", () => {
    const f = applySaved({ id: "1", scope: "collection", name: "Rot", filters: { colors: ["R"] } as never });
    expect(f).toMatchObject({ colors: ["R"], search: "", set: "", sort: "color" });
  });
});
