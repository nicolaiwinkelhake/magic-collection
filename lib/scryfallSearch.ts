// Baut Scryfall-Suchqueries für Deck-Vorschläge – rein funktional und damit
// gut testbar. Nutzt Scryfalls Oracle-Tags (otag:) für hohe Trefferqualität
// und schränkt auf die Farbidentität des Commanders + Legalität im Format ein.

import { deckFormat, SIDEBOARD_MAX } from "@/lib/deckFormats";
import { isLand } from "@/lib/cardRoles";
import { hasRole, type DeckCardLike, type RolesByName } from "@/lib/deckAnalysis";

export type SuggestionCategory = "ramp" | "removal" | "draw" | "wipe" | "creature" | "side";

const SEARCH: Record<SuggestionCategory, string> = {
  ramp: "otag:ramp",
  removal: "otag:removal",
  draw: "otag:card-advantage",
  wipe: "otag:board-wipe",
  creature: "t:creature pow>=2",
  side: "(otag:graveyard-hate or otag:artifact-removal or otag:enchantment-removal)",
};

export const CATEGORY_LABEL: Record<SuggestionCategory, string> = {
  ramp: "Ramp",
  removal: "Removal",
  draw: "Kartenziehen",
  wipe: "Board Wipe",
  creature: "Kreaturen",
  side: "Karten fürs Sideboard",
};

// Farbidentität als Scryfall-Kürzel: ["W","U","B"] -> "wub", leer -> "c".
export function colorIdentityToken(colorIdentity: string[]): string {
  if (!colorIdentity || colorIdentity.length === 0) return "c";
  const order = ["W", "U", "B", "R", "G"];
  return order
    .filter((c) => colorIdentity.includes(c))
    .join("")
    .toLowerCase();
}

export function buildSuggestionQuery(
  category: SuggestionCategory,
  colorIdentity: string[],
  format = "commander"
): string {
  const id = colorIdentityToken(colorIdentity);
  // id<= : Karten, deren Farbidentität in der des Commanders enthalten ist
  // 60-Karten-Formate sind schneller: nur günstige Karten vorschlagen
  const cheap = deckFormat(format).commander ? "" : " mv<=3 -t:land -otag:ramp -o:commander";
  return `${SEARCH[category]} id<=${id} legal:${format}${cheap} -is:funny`;
}

// Vollständige Such-URL inkl. Sortierung nach Popularität (edhrec) und
// eindeutigen Karten.
export function buildSuggestionUrl(
  category: SuggestionCategory,
  colorIdentity: string[],
  format = "commander"
): string {
  const q = buildSuggestionQuery(category, colorIdentity, format);
  const params = new URLSearchParams({
    q,
    order: "edhrec",
    unique: "cards",
    dir: "asc",
  });
  return `https://api.scryfall.com/cards/search?${params.toString()}`;
}

/**
 * Wofür ein 60-Karten-Deck Vorschläge bekommt. Grobe Untergrenzen in Kopien –
 * ein Kontrolldeck darf weniger Kreaturen haben, dann sind es eben Ideen.
 */
export function constructedCategories(cards: DeckCardLike[], sideCount: number, roles?: RolesByName): SuggestionCategory[] {
  const spells = cards.filter((c) => !isLand(c));
  const count = (role: "removal" | "draw") => spells.filter((c) => hasRole(c, role, roles)).length;
  const out: SuggestionCategory[] = [];
  if (count("removal") < 6) out.push("removal");
  if (spells.filter((c) => /\bCreature\b/.test(c.type_line ?? "")).length < 12) out.push("creature");
  if (count("draw") < 4) out.push("draw");
  if (sideCount < SIDEBOARD_MAX) out.push("side");
  return out;
}

/** Karten aus der eigenen Sammlung nach vorn, sonst Reihenfolge der Suche; jede Karte nur einmal. */
export function ownedFirst<T extends { name: string }>(cards: T[], owned: { has(name: string): boolean }, taken: Set<string>, limit: number): T[] {
  const isOwned = (c: T) => owned.has(c.name.toLowerCase());
  const free = cards.filter((c) => !taken.has(c.name));
  const out = [...free.filter(isOwned), ...free.filter((c) => !isOwned(c))].slice(0, limit);
  for (const c of out) taken.add(c.name);
  return out;
}
