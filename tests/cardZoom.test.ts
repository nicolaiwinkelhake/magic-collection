import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Vereinbarung (CLAUDE.md): Jedes Kartenbild lässt sich groß ansehen.
// Komponenten mit Bildern brauchen CardViewer, useCardViewer oder stehen hier
// mit Begründung.
const WITHOUT: Record<string, string> = {
  "CardViewer.tsx": "ist die Großansicht",
  "CardGrid.tsx": "eigenes Kartendetail (SwipeSheet)",
  "StatsClient.tsx": "öffnet das Kartendetail von CardGrid",
  "DeckAnalysisParts.tsx": "eigene Großansicht im Tausch-Vergleich",
  "CommanderRanking.tsx": "führt zur Commander-Seite, dort Großansicht",
  "DecksClient.tsx": "Deck-Kachel, führt ins Deck",
  "TradesClient.tsx": "Trade-Kachel, führt in den Trade",
  "IconUpdateHint.tsx": "App-Symbol, keine Karte",
  "discoverShared.tsx": "nur das Vorschaubild selbst; geprüft wird, wer es nutzt",
};

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(`${dir}/${d.name}`) : d.name.endsWith(".tsx") ? [`${dir}/${d.name}`] : []));

describe("Kartenbilder", () => {
  it("haben überall eine Großansicht", () => {
    const missing = [...files("components"), ...files("app")].filter((f) => {
      const src = readFileSync(f, "utf8");
      return /<(Image|img|Thumb)\s/.test(src) && !/<CardViewer\s|useCardViewer\(\)/.test(src) && !WITHOUT[f.split("/").pop()!];
    });
    expect(missing).toEqual([]);
  });
});
