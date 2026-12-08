// In welchen Decks steckt eine Karte? (rein, getestet) – für die Anzeige in
// der Sammlung. Jede Deckkarte wird genau EINEM Sammlungseintrag zugeordnet:
// bevorzugt derselbe Druck (und Foil), sonst ein anderer Druck derselben
// Karte, solange dort noch Exemplare frei sind. So trägt nicht jeder Druck
// einer Karte das Deck-Abzeichen, nur weil irgendein Exemplar verbaut ist.
// Standardländer werden nicht zugeordnet – davon hat man meist beliebig
// viele, und im Deck stehen sie oft, ohne aus der Sammlung zu stammen.

import { cardKey } from "@/lib/wishlistMatch";

export type DeckUse = {
  deckId: string;
  deckName: string;
  count: number;
  /** im Side Deck (Migration 059) */
  side?: boolean;
  /** Testdeck (Migration 060) */
  test?: boolean;
};

type DeckCardRef = { deck_id: string; name: string; scryfall_id?: string | null; foil?: boolean | null; side?: boolean | null };
type DeckRef = { id: string; name: string; is_test?: boolean | null };

/** Anzeigename: "Deck XY", "Side Deck XY", "Test Deck XY" */
export function deckUseLabel(u: DeckUse): string {
  if (u.test) return `Test Deck ${u.deckName}${u.side ? " (Side)" : ""}`;
  if (u.side) return `Side Deck ${u.deckName}`;
  return u.deckName;
}

/** Zeile aus der Datenbankfunktion shared_deck_usage (Migration 060) */
export type DeckUsageRow = {
  deck_id: string;
  deck_name: string;
  is_test: boolean | null;
  side: boolean | null;
  name: string;
  scryfall_id: string | null;
  foil: boolean | null;
};

/**
 * Deck-Belegung eines Besitzers laden (eigene oder freigegebene Sammlung).
 * Seitenweise mit vollständiger Sortierung, damit beim Blättern nichts
 * doppelt kommt oder fehlt. Fehler → leere Liste (Markierung entfällt).
 */
export async function loadDeckUsageRows(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: { rpc: (fn: string, args: Record<string, unknown>) => any },
  ownerId: string,
): Promise<DeckUsageRow[]> {
  const out: DeckUsageRow[] = [];
  const PAGE = 1000;
  for (let from = 0; from < 50000; from += PAGE) {
    const { data, error } = await supabase
      .rpc("shared_deck_usage", { p_owner: ownerId })
      .order("deck_id")
      .order("side")
      .order("name")
      .order("scryfall_id")
      .order("foil")
      .range(from, from + PAGE - 1);
    if (error || !data) return out;
    out.push(...(data as DeckUsageRow[]));
    if (data.length < PAGE) break;
  }
  return out;
}

/** shared_deck_usage-Zeilen → Eingaben für deckUsage */
export function fromUsageRows(rows: DeckUsageRow[]): { deckCards: DeckCardRef[]; decks: DeckRef[] } {
  const decks = new Map<string, DeckRef>();
  for (const r of rows) if (!decks.has(r.deck_id)) decks.set(r.deck_id, { id: r.deck_id, name: r.deck_name, is_test: !!r.is_test });
  return {
    deckCards: rows.map((r) => ({ deck_id: r.deck_id, name: r.name, scryfall_id: r.scryfall_id, foil: r.foil, side: !!r.side })),
    decks: Array.from(decks.values()),
  };
}

const sortUses = (a: DeckUse, b: DeckUse) =>
  Number(!!a.test) - Number(!!b.test) || Number(!!a.side) - Number(!!b.side) || a.deckName.localeCompare(b.deckName, "de");
type CollectionRef = { id: string; name: string; scryfall_id?: string | null; foil?: boolean | null; quantity?: number | null };

export const BASIC_LAND = /^(Snow-Covered )?(Plains|Island|Swamp|Mountain|Forest|Wastes)$/;

/** Ergebnis je Sammlungseintrag (card.id). */
export function deckUsage(deckCards: DeckCardRef[], decks: DeckRef[], cards: CollectionRef[]): Record<string, DeckUse[]> {
  const deckName = new Map(decks.map((d) => [d.id, d.name]));
  const isTest = new Set(decks.filter((d) => d.is_test).map((d) => d.id));
  const byName = new Map<string, CollectionRef[]>();
  for (const c of cards) {
    const list = byName.get(c.name);
    if (list) list.push(c);
    else byName.set(c.name, [c]);
  }
  const used = new Map<string, number>(); // card.id → zugeordnete Exemplare
  const perCard = new Map<string, Map<string, number>>(); // card.id → "deck|side" → Anzahl
  const free = (c: CollectionRef) => Math.max(1, c.quantity ?? 1) - (used.get(c.id) ?? 0);

  // Deckkarten mit genauem Druck zuerst – sie haben den klarsten Platz
  const ordered = deckCards
    .filter((d) => deckName.has(d.deck_id) && !BASIC_LAND.test(d.name))
    .sort((a, b) => Number(!!b.scryfall_id) - Number(!!a.scryfall_id));
  for (const d of ordered) {
    const candidates = byName.get(d.name);
    if (!candidates?.length) continue; // nicht in der Sammlung
    const rank = (c: CollectionRef) =>
      (d.scryfall_id && c.scryfall_id === d.scryfall_id ? 2 : 0) + (d.foil != null && !!c.foil === !!d.foil ? 1 : 0);
    const best =
      [...candidates].filter((c) => free(c) > 0).sort((a, b) => rank(b) - rank(a))[0] ??
      // alle Exemplare schon verbaut: dem passendsten Eintrag zuordnen (zeigt den Hinweis "mehr verbaut als vorhanden")
      [...candidates].sort((a, b) => rank(b) - rank(a))[0];
    used.set(best.id, (used.get(best.id) ?? 0) + 1);
    const m = perCard.get(best.id) ?? new Map<string, number>();
    const k = `${d.deck_id}|${d.side ? 1 : 0}`;
    m.set(k, (m.get(k) ?? 0) + 1);
    perCard.set(best.id, m);
  }

  const out: Record<string, DeckUse[]> = {};
  for (const [cardId, m] of perCard) {
    out[cardId] = Array.from(m, ([k, count]) => {
      const [deckId, side] = k.split("|");
      const u: DeckUse = { deckId, deckName: deckName.get(deckId)!, count };
      if (side === "1") u.side = true;
      if (isTest.has(deckId)) u.test = true;
      return u;
    }).sort(sortUses);
  }
  return out;
}

/** Wie viele Exemplare sind in Decks verbaut? */
export function copiesInDecks(uses: DeckUse[] | undefined): number {
  return (uses ?? []).reduce((s, u) => s + u.count, 0);
}

/**
 * Deck-Belegung nach Kartenname (jede Version, Vorderseite zählt) – für
 * Wunschliste und Trades, wo es keinen Sammlungseintrag gibt.
 * Standardländer zählen nicht. Optional nur für bestimmte Namen.
 */
export function usesByName(rows: DeckUsageRow[], onlyNames?: Iterable<string>): Record<string, DeckUse[]> {
  const only = onlyNames ? new Set(Array.from(onlyNames, cardKey)) : null;
  const acc = new Map<string, Map<string, DeckUse>>();
  for (const r of rows) {
    if (BASIC_LAND.test(r.name)) continue;
    const k = cardKey(r.name);
    if (only && !only.has(k)) continue;
    const m = acc.get(k) ?? new Map<string, DeckUse>();
    const id = `${r.deck_id}|${r.side ? 1 : 0}`;
    const u = m.get(id) ?? { deckId: r.deck_id, deckName: r.deck_name, count: 0, ...(r.side ? { side: true } : {}), ...(r.is_test ? { test: true } : {}) };
    u.count += 1;
    m.set(id, u);
    acc.set(k, m);
  }
  const out: Record<string, DeckUse[]> = {};
  for (const [k, m] of acc) out[k] = Array.from(m.values()).sort(sortUses);
  return out;
}
