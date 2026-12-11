import { describe, expect, it } from "vitest";
import { onDialog, onToast, confirmDialog, promptDialog, actionSheet, showToast, parseEuro } from "@/lib/dialogs";

describe("parseEuro", () => {
  it("liest Komma, Punkt und Euro-Zeichen", () => {
    expect(parseEuro("12,50")).toBe(12.5);
    expect(parseEuro("12.5 €")).toBe(12.5);
    expect(parseEuro(" 3 ")).toBe(3);
    expect(parseEuro("0")).toBe(0);
  });
  it("lehnt Ungültiges ab", () => {
    expect(parseEuro("")).toBeNull();
    expect(parseEuro(null)).toBeNull();
    expect(parseEuro("abc")).toBeNull();
    expect(parseEuro("-2")).toBeNull();
  });
});

describe("Dialog-Ereignisse", () => {
  it("confirm und prompt werden über den Host beantwortet", async () => {
    const off = onDialog((d) => (d.kind === "confirm" ? d.resolve(true) : d.kind === "prompt" ? d.resolve("Binder") : d.resolve(1)));
    await expect(confirmDialog({ title: "Löschen?" })).resolves.toBe(true);
    await expect(promptDialog({ title: "Name" })).resolves.toBe("Binder");
    await expect(actionSheet({ title: "Deck", actions: [{ label: "A" }, { label: "B" }] })).resolves.toBe(1);
    off();
  });
  it("Einblendungen erhalten fortlaufende IDs und Optionen", () => {
    const got: Array<{ id: number; text: string; tone?: string }> = [];
    const off = onToast((t) => got.push(t));
    showToast("A");
    showToast("B", { tone: "error" });
    off();
    expect(got.map((t) => t.text)).toEqual(["A", "B"]);
    expect(got[1].id).toBeGreaterThan(got[0].id);
    expect(got[1].tone).toBe("error");
  });
});
