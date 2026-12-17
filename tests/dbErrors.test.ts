import { describe, expect, it, vi } from "vitest";
import { loadErrorText, retryTransient } from "@/lib/dbErrors";

describe("retryTransient", () => {
  it("wiederholt nach einem Zeitlimit und liefert das zweite Ergebnis", async () => {
    const run = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("canceling statement due to statement timeout"))
      .mockResolvedValueOnce("ok");
    await expect(retryTransient(run, 2, 0)).resolves.toBe("ok");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("wiederholt dauerhafte Fehler nicht", async () => {
    const run = vi.fn<() => Promise<string>>().mockRejectedValue(new Error("permission denied for table cards"));
    await expect(retryTransient(run, 2, 0)).rejects.toThrow("permission denied");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("gibt nach der letzten Wiederholung auf", async () => {
    const run = vi.fn<() => Promise<string>>().mockRejectedValue(new Error("statement timeout"));
    await expect(retryTransient(run, 2, 0)).rejects.toThrow("statement timeout");
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe("loadErrorText", () => {
  it("erklärt Überlastung auf Deutsch", () => {
    expect(loadErrorText("canceling statement due to statement timeout")).toMatch(/ausgelastet/);
  });
  it("lässt andere Fehler stehen", () => {
    expect(loadErrorText("relation does not exist")).toBe("relation does not exist");
  });
});
