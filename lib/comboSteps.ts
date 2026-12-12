// Anleitung zu einer Combo ohne KI – direkt aus den Angaben von Commander
// Spellbook: wo jede Karte zu Beginn liegen muss, Voraussetzungen, Ablauf.

const ZONE: Record<string, string> = {
  B: "auf dem Spielfeld",
  H: "auf der Hand",
  G: "im Friedhof",
  E: "im Exil",
  L: "in der Bibliothek",
  C: "in der Kommandozone",
};

export type ComboStartCard = { name: string; zones: string[]; mustBeCommander?: boolean };

/** „Sanguine Bond: auf dem Spielfeld“, mehrere Zonen mit „oder“; Commander-Pflicht als Zusatz. */
export function comboStart(cards: ComboStartCard[]): string[] {
  return cards.map((c) => {
    const where = c.zones.map((z) => ZONE[z] ?? z).join(" oder ");
    const parts = [where, c.mustBeCommander ? "muss dein Commander sein" : ""].filter(Boolean);
    return parts.length ? `${c.name}: ${parts.join(" – ")}` : c.name;
  });
}
