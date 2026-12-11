// Kennzahlen, Suche und Sortierung für die Deck-Übersicht (/decks, /testdecks).
import type { Deck } from "@/lib/deckTypes";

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

/** Karten, Wert und fehlende Karten (nicht in der Sammlung, ohne Commander) je Deck. */
export function deckStats(cards: DeckCardLite[], ownedNames: Set<string>): Record<string, DeckStats> {
  const out: Record<string, DeckStats> = {};
  for (const c of cards) {
    const s = (out[c.deck_id] ??= { cards: 0, value: 0, missing: 0 });
    s.cards += 1;
    s.value += cardPrice(c);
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

/** Suche (Deckname, Commander, Partner) + Farbfilter (Deck muss alle Farben enthalten) + Sortierung. */
export function filterSortDecks(
  decks: Deck[],
  stats: Record<string, DeckStats>,
  opts: { query?: string; colors?: string[]; sort?: DeckSort },
): Deck[] {
  const q = (opts.query ?? "").trim().toLowerCase();
  const colors = opts.colors ?? [];
  const list = decks.filter((d) => {
    if (q && ![d.name, d.commander_name, d.partner_name].some((s) => s?.toLowerCase().includes(q))) return false;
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
