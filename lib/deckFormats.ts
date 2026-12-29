// Formate, in denen ein Deck angelegt werden kann (decks.format, Migration 072/073).
// Die Schlüssel entsprechen den Scryfall-Namen (legalities / legal:<format>).

export type DeckFormatKey =
  | "commander" | "brawl" | "standardbrawl" | "paupercommander" | "duel"
  | "standard" | "pioneer" | "modern" | "legacy" | "vintage" | "pauper";

export type DeckFormat = {
  key: DeckFormatKey;
  label: string;
  /** mit Commander: genaue Kartenzahl inkl. Commander; ohne: Mindestzahl */
  size: 60 | 100;
  hint: string;
  /** Deck mit Commander (jede Karte einmal) – sonst bis zu 4 Kopien und Sideboard */
  commander: boolean;
  /** Deck-Check und Empfehlungen aus EDHREC (Commander-Daten) sinnvoll? */
  edhrec: boolean;
};

export const SIDEBOARD_MAX = 15;

const constructed = (key: DeckFormatKey, label: string, pool: string): DeckFormat => ({
  key,
  label,
  size: 60,
  hint: `Ab 60 Karten, bis zu 4 Kopien je Karte, Sideboard bis 15. ${pool}`,
  commander: false,
  edhrec: false,
});

export const DECK_FORMATS: DeckFormat[] = [
  { key: "commander", label: "Commander", size: 100, hint: "100 Karten, jede nur einmal", commander: true, edhrec: true },
  { key: "brawl", label: "Brawl", size: 100, hint: "100 Karten, Kartenpool von Arena, auch Planeswalker als Commander", commander: true, edhrec: true },
  { key: "standardbrawl", label: "Standard Brawl", size: 60, hint: "60 Karten aus Standard, auch Planeswalker als Commander", commander: true, edhrec: false },
  { key: "paupercommander", label: "Pauper Commander", size: 100, hint: "100 Karten, nur Commons, Commander ist eine Uncommon-Kreatur", commander: true, edhrec: false },
  { key: "duel", label: "Duel Commander", size: 100, hint: "100 Karten, 1 gegen 1 mit eigener Bannliste", commander: true, edhrec: true },
  constructed("standard", "Standard", "Sets der letzten Jahre"),
  constructed("pioneer", "Pioneer", "Sets ab Return to Ravnica (2012)"),
  constructed("modern", "Modern", "Sets ab der 8. Edition (2003)"),
  constructed("legacy", "Legacy", "Fast alle Karten, mit Bannliste"),
  constructed("vintage", "Vintage", "Fast alle Karten, einige nur einmal erlaubt"),
  constructed("pauper", "Pauper", "Nur Karten, die es als Common gibt"),
];

export function isDeckFormat(v: unknown): v is DeckFormatKey {
  return DECK_FORMATS.some((f) => f.key === v);
}

/** Format eines Decks; unbekannt/leer = Commander. */
export function deckFormat(key: string | null | undefined): DeckFormat {
  return DECK_FORMATS.find((f) => f.key === key) ?? DECK_FORMATS[0];
}

/** Formate, zu denen ein Deck wechseln kann (mit ↔ ohne Commander geht nicht). */
export function switchableFormats(from: DeckFormat): DeckFormat[] {
  return DECK_FORMATS.filter((f) => f.commander === from.commander);
}

/** Passt die Kartenzahl zum Format? */
export function deckSizeOk(format: DeckFormat, cards: number): boolean {
  return format.commander ? cards === format.size : cards >= format.size;
}
