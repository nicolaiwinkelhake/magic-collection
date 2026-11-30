import { describe, expect, it } from "vitest";
import { binderPages } from "@/components/BinderView";

describe("Binder-Seiten", () => {
  it("9 Fächer je Seite, Rest auf der letzten Seite", () => {
    const pages = binderPages(Array.from({ length: 20 }, (_, i) => i));
    expect(pages.map((p) => p.length)).toEqual([9, 9, 2]);
    expect(pages[2]).toEqual([18, 19]);
  });
  it("leer: eine leere Seite", () => {
    expect(binderPages([])).toEqual([[]]);
  });
});
