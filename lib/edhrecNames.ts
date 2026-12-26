// EDHREC führt doppelseitige Karten nur mit der Vorderseite ("Kessig
// Naturalist"), Decks und Sammlungen mit vollem Namen ("Kessig Naturalist //
// Lord of the Ulvenwald"). Ohne Abgleich gilt so eine Karte als "spielt
// niemand". Geteilte Karten ("Fire // Ice") heißen auf beiden Seiten gleich.

const front = (name: string) => name.split(" // ")[0];

/**
 * EDHREC-Einträge auf die Schreibweise der eigenen Daten umbenennen (rein,
 * getestet). `sources` nach Vorrang: Deck, Sammlung, Freunde. Je Quelle zählt
 * erst der exakte Name, dann die Vorderseite; Unbekanntes bleibt unverändert.
 */
export function nameAligner(...sources: Array<Iterable<string>>): <T extends { name: string }>(cards: T[]) => T[] {
  const lookups = sources.map((names) => {
    const exact = new Set(names);
    const byFront = new Map<string, string>();
    for (const n of exact) {
      const [a, b] = n.split(" // ");
      // "Sol Ring // Sol Ring" (Kunstkarte) ist nicht die Karte "Sol Ring"
      if (b && a !== b && !byFront.has(a)) byFront.set(a, n);
    }
    return { exact, byFront };
  });
  return (cards) =>
    cards.map((c) => {
      for (const { exact, byFront } of lookups) {
        if (exact.has(c.name)) return c;
        const full = byFront.get(c.name);
        if (full) return { ...c, name: full };
      }
      return c;
    });
}

/** Kurzform für eine einzelne Liste. */
export function alignNames<T extends { name: string }>(cards: T[], ...sources: Array<Iterable<string>>): T[] {
  return nameAligner(...sources)(cards);
}

/** Name → Wert, wobei für "A // B" auch ein Eintrag unter "A" gilt. */
export function getByName<T>(map: Map<string, T>, name: string): T | undefined {
  return map.get(name) ?? map.get(front(name));
}
