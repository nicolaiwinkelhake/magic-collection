import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Öffentliche Seiten ohne Ladegerüst (reine Formulare)
const WITHOUT = new Set(["login", "signup", "forgot-password", "reset-password"]);

describe("Ladegerüste", () => {
  it("kein app/loading.tsx: das erste router.refresh() würde sonst den Seitenzustand verwerfen (Next 14)", () => {
    expect(existsSync("app/loading.tsx")).toBe(false);
  });
  it("jeder Bereich mit Seite hat ein eigenes Gerüst", () => {
    const missing = readdirSync("app", { withFileTypes: true })
      .filter((d) => d.isDirectory() && !WITHOUT.has(d.name) && existsSync(`app/${d.name}/page.tsx`) && !existsSync(`app/${d.name}/loading.tsx`))
      .map((d) => d.name);
    expect(missing).toEqual([]);
  });
});
