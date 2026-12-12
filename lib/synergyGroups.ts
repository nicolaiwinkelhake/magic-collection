// Synergien je Deck gliedern (Entdecken → Synergien):
// - "Vorhanden": Combos, deren Karten alle schon im Deck stecken.
// - "Zu erweitern": Combos, von denen das Deck schon mindestens eine Karte hat
//   und die zur Farbidentität passen – die übrigen Karten liegen in der
//   Sammlung oder es fehlt genau eine (Freund/kaufen).
// Nur Combos – einzelne passende Karten gehören in den Deck-Check.
// Combos ohne passendes Deck landen unter "others".

export type SynergyDeckRef = {
  id: string;
  name: string;
  identity: string[];
  cards: string[];
};

export type ComboInput = {
  id?: string | null;
  cards: string[];
  produces: string[];
  /** Farbidentität (WUBRG); unbekannt → kann keinem Deck zum Erweitern zugeordnet werden */
  identity?: string[] | null;
  /** fehlt in der Sammlung (nur bei Fast-Combos) */
  missing?: string | null;
};

export type ExtendCombo<T extends ComboInput> = T & {
  /** schon im Deck */
  inDeck: string[];
  /** in der Sammlung, aber nicht im Deck */
  fromCollection: string[];
};

export type DeckSynergies<T extends ComboInput> = {
  deckId: string;
  present: T[];
  extend: ExtendCombo<T>[];
};

export function groupSynergies<T extends ComboInput>(
  decks: SynergyDeckRef[],
  complete: T[],
  almost: T[],
  opts: { maxExtend?: number } = {},
): { decks: DeckSynergies<T>[]; others: { complete: T[]; almost: T[] } } {
  const maxExtend = opts.maxExtend ?? 6;
  const used = new Set<T>();
  const out = decks.map((d) => {
    const names = new Set(d.cards);
    const fits = (c: T) => Array.isArray(c.identity) && c.identity.every((x) => d.identity.includes(x));
    const present = complete.filter((c) => c.cards.every((n) => names.has(n)));
    present.forEach((c) => used.add(c));
    const picked = [...complete, ...almost]
      .filter((c) => !present.includes(c) && fits(c) && c.cards.some((n) => names.has(n)))
      .map((c) => ({ c, share: c.cards.filter((n) => names.has(n)).length / c.cards.length }))
      // wenig Aufwand zuerst: komplette vor Fast-Combos, dann meiste Karten schon im Deck
      .sort((a, b) => Number(!!a.c.missing) - Number(!!b.c.missing) || b.share - a.share)
      .slice(0, maxExtend)
      .map((x) => x.c);
    picked.forEach((c) => used.add(c));
    const extend = picked.map((c) => ({
      ...c,
      inDeck: c.cards.filter((n) => names.has(n)),
      fromCollection: c.cards.filter((n) => !names.has(n) && n !== c.missing),
    }));
    return { deckId: d.id, present, extend };
  });
  return {
    decks: out,
    others: { complete: complete.filter((c) => !used.has(c)), almost: almost.filter((c) => !used.has(c)) },
  };
}
