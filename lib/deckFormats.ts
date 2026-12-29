// Formate, in denen ein Deck angelegt werden kann (decks.format, Migration 072).
// Die Schlüssel entsprechen den Scryfall-Namen (legalities / legal:<format>).

export type DeckFormatKey = "commander" | "brawl" | "standardbrawl" | "paupercommander" | "duel";

export type DeckFormat = {
  key: DeckFormatKey;
  label: string;
  /** genaue Kartenzahl inkl. Commander */
  size: 60 | 100;
  hint: string;
  /** Deck-Check und Empfehlungen aus EDHREC (Commander-Daten) sinnvoll? */
  edhrec: boolean;
};

export const DECK_FORMATS: DeckFormat[] = [
  { key: "commander", label: "Commander", size: 100, hint: "100 Karten, jede nur einmal", edhrec: true },
  { key: "brawl", label: "Brawl", size: 100, hint: "100 Karten, Kartenpool von Arena, auch Planeswalker als Commander", edhrec: true },
  { key: "standardbrawl", label: "Standard Brawl", size: 60, hint: "60 Karten aus Standard, auch Planeswalker als Commander", edhrec: false },
  { key: "paupercommander", label: "Pauper Commander", size: 100, hint: "100 Karten, nur Commons, Commander ist eine Uncommon-Kreatur", edhrec: false },
  { key: "duel", label: "Duel Commander", size: 100, hint: "100 Karten, 1 gegen 1 mit eigener Bannliste", edhrec: true },
];

export function isDeckFormat(v: unknown): v is DeckFormatKey {
  return DECK_FORMATS.some((f) => f.key === v);
}

/** Format eines Decks; unbekannt/leer = Commander. */
export function deckFormat(key: string | null | undefined): DeckFormat {
  return DECK_FORMATS.find((f) => f.key === key) ?? DECK_FORMATS[0];
}
