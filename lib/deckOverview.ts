// Kennzahlen, Suche und Sortierung für die Deck-Übersicht (/decks, /testdecks).
import type { Deck } from "@/lib/deckTypes";
import { DECK_FORMATS, deckFormat, type DeckFormat, type DeckFormatKey } from "@/lib/deckFormats";

export type DeckCardLite = {
  deck_id: string;
  name: string;
  foil: boolean | null;
  is_commander: boolean;
  price_eur: number | null;
  price_eur_foil: number | null;
};

export type DeckStats = { cards: number; value: number; missing: number };

export const cardPrice = (c: Pick<DeckCardLite, "foil" | "price_eur" | "price_eur_foil">) =>
  (c.foil ? c.price_eur_foil ?? c.price_eur : c.price_eur) ?? 0;

/**
 * Zählt die Karte zum Deckwert? In Testdecks nur, wenn sie (nach Name) in der
 * Sammlung liegt – auch der Commander. In normalen Decks zählt jede Karte.
 */
export const countsForValue = (name: string, isTest: boolean, ownedNames: Set<string>) =>
  !isTest || ownedNames.has(name.toLowerCase());

/** Deckwert zum aktuellen Preis (Testdeck: nur Karten aus der Sammlung). */
export const deckCardsValue = (
  cards: Pick<DeckCardLite, "name" | "foil" | "price_eur" | "price_eur_foil">[],
  isTest: boolean,
  ownedNames: Set<string>,
) => cards.reduce((sum, c) => sum + (countsForValue(c.name, isTest, ownedNames) ? cardPrice(c) : 0), 0);

/** Nächtlicher Schnappschuss: Wert je Deck. Decks ohne eigene Karten stehen mit 0 drin. */
export function deckSnapshotValues(
  cards: { deck_id: string; name: string; price_eur: number | null }[],
  decks: { id: string; user_id: string; is_test: boolean | null }[],
  ownedByUser: Map<string, Set<string>>,
): Map<string, number> {
  const deckOf = new Map(decks.map((d) => [d.id, d]));
  const none = new Set<string>();
  const out = new Map<string, number>();
  for (const c of cards) {
    const d = deckOf.get(c.deck_id);
    if (!d) continue; // Deck wurde währenddessen gelöscht
    const counts = countsForValue(c.name, !!d.is_test, ownedByUser.get(d.user_id) ?? none);
    out.set(c.deck_id, (out.get(c.deck_id) ?? 0) + (counts ? c.price_eur ?? 0 : 0));
  }
  return out;
}

/** Karten, Wert (Testdecks: nur Karten aus der Sammlung) und fehlende Karten (nicht in der Sammlung, ohne Commander) je Deck. */
export function deckStats(cards: DeckCardLite[], ownedNames: Set<string>, isTest = false): Record<string, DeckStats> {
  const out: Record<string, DeckStats> = {};
  for (const c of cards) {
    const s = (out[c.deck_id] ??= { cards: 0, value: 0, missing: 0 });
    s.cards += 1;
    if (countsForValue(c.name, isTest, ownedNames)) s.value += cardPrice(c);
    if (!c.is_commander && !ownedNames.has(c.name.toLowerCase())) s.missing += 1;
  }
  for (const s of Object.values(out)) s.value = Math.round(s.value * 100) / 100;
  return out;
}

export type DeckSort = "new" | "name" | "value" | "cards";
export const DECK_SORTS: { key: DeckSort; label: string }[] = [
  { key: "new", label: "Neueste" },
  { key: "name", label: "Name" },
  { key: "value", label: "Wert" },
  { key: "cards", label: "Kartenzahl" },
];

const EMPTY: DeckStats = { cards: 0, value: 0, missing: 0 };

/** Formate, die in der Liste vorkommen, mit Anzahl (für die Filter-Chips). */
export function usedFormats(decks: Deck[]): { format: DeckFormat; count: number }[] {
  return DECK_FORMATS.map((format) => ({ format, count: decks.filter((d) => deckFormat(d.format).key === format.key).length })).filter((f) => f.count > 0);
}

/** Suche (Deckname, Commander, Partner) + Format + Farbfilter (Deck muss alle Farben enthalten) + Sortierung. */
export function filterSortDecks(
  decks: Deck[],
  stats: Record<string, DeckStats>,
  opts: { query?: string; colors?: string[]; format?: DeckFormatKey | null; sort?: DeckSort },
): Deck[] {
  const q = (opts.query ?? "").trim().toLowerCase();
  const colors = opts.colors ?? [];
  const list = decks.filter((d) => {
    if (q && ![d.name, d.commander_name, d.partner_name].some((s) => s?.toLowerCase().includes(q))) return false;
    if (opts.format && deckFormat(d.format).key !== opts.format) return false;
    if (colors.length) {
      const ci = d.color_identity ?? [];
      if (colors.includes("C") ? ci.length > 0 : !colors.every((c) => ci.includes(c))) return false;
    }
    return true;
  });
  const st = (d: Deck) => stats[d.id] ?? EMPTY;
  const by: Record<DeckSort, (a: Deck, b: Deck) => number> = {
    new: (a, b) => b.created_at.localeCompare(a.created_at),
    name: (a, b) => a.name.localeCompare(b.name, "de"),
    value: (a, b) => st(b).value - st(a).value,
    cards: (a, b) => st(b).cards - st(a).cards,
  };
  return [...list].sort(by[opts.sort ?? "new"]);
}

const WUBRG = ["W", "U", "B", "R", "G"];

// Schlüssel in WUBRG-Reihenfolge; die Reihenfolge hier ist auch die der Ordner.
const COMBO_NAMES: Record<string, string> = {
  W: "Mono-Weiß", U: "Mono-Blau", B: "Mono-Schwarz", R: "Mono-Rot", G: "Mono-Grün",
  WU: "Azorius", UB: "Dimir", BR: "Rakdos", RG: "Gruul", WG: "Selesnya",
  WB: "Orzhov", UR: "Izzet", BG: "Golgari", WR: "Boros", UG: "Simic",
  WUB: "Esper", UBR: "Grixis", BRG: "Jund", WRG: "Naya", WUG: "Bant",
  WBG: "Abzan", WUR: "Jeskai", UBG: "Sultai", WBR: "Mardu", URG: "Temur",
  UBRG: "Ohne Weiß", WBRG: "Ohne Blau", WURG: "Ohne Schwarz", WUBG: "Ohne Rot", WUBR: "Ohne Grün",
  WUBRG: "Fünffarbig",
  C: "Farblos",
};
const COMBO_ORDER = Object.keys(COMBO_NAMES);

export type DeckFolder = { key: string; name: string; colors: string[]; decks: Deck[]; value: number };

/** Decks nach Farbkombination (Dimir, Esper …) bündeln; die Reihenfolge der Decks bleibt erhalten. */
export function groupDecksByColors(decks: Deck[], stats: Record<string, DeckStats>): DeckFolder[] {
  const folders = new Map<string, DeckFolder>();
  for (const d of decks) {
    const colors = WUBRG.filter((c) => d.color_identity?.includes(c));
    const key = colors.join("") || "C";
    let f = folders.get(key);
    if (!f) folders.set(key, (f = { key, name: COMBO_NAMES[key], colors, decks: [], value: 0 }));
    f.decks.push(d);
    f.value += stats[d.id]?.value ?? 0;
  }
  return [...folders.values()].sort((a, b) => COMBO_ORDER.indexOf(a.key) - COMBO_ORDER.indexOf(b.key));
}
