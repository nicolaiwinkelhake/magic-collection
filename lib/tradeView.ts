// Trade-Ansicht (rein, getestet): Phase und Statusleiste, was die andere
// Seite zuletzt geändert hat, sprechende Verfügbarkeit von Karten und die
// Reihenfolge der Kartenauswahl (Wünsche zuerst, Karten aus Decks nicht).

export type TradeStatus = "pending" | "accepted" | "completed" | "declined" | "cancelled";

/** neu = noch nicht gesendet · mine = du bist dran · theirs = Partner ist dran */
export type TradeStage = "new" | "mine" | "theirs" | "agreed" | "done" | "ended";

export function tradeStage(t: { status: string; partner_id: string; awaiting_id?: string | null } | null, me: string): TradeStage {
  if (!t) return "new";
  if (t.status === "pending") return (t.awaiting_id ?? t.partner_id) === me ? "mine" : "theirs";
  if (t.status === "accepted") return "agreed";
  if (t.status === "completed") return "done";
  return "ended";
}

/** Bis zur Vereinbarung können beide ändern. */
export const canEditStage = (s: TradeStage) => s === "new" || s === "mine" || s === "theirs";

export const TRADE_STEPS = ["Entwurf", "Verhandlung", "Vereinbart", "Getauscht"] as const;

/** Aktueller Schritt der Statusleiste (abgelehnt/abgesagt: -1, keiner leuchtet) */
export function stepIndex(s: TradeStage): number {
  return { new: 0, mine: 1, theirs: 1, agreed: 2, done: 3, ended: -1 }[s];
}

export type ChangeItem = {
  name: string;
  foil?: boolean | null;
  quantity?: number | null;
  from_user_id: string;
  scryfall_id?: string | null;
  image_url?: string | null;
  price?: number | null;
};
export type LastChange = { by: string; at?: string; added?: ChangeItem[] | null; removed?: ChangeItem[] | null };

export type ChangeLine = { kind: "add" | "remove"; text: string };

const label = (i: ChangeItem) => `${(i.quantity ?? 1) > 1 ? `${i.quantity}× ` : ""}${i.name}${i.foil ? " (Foil)" : ""}`;

/**
 * Was hat die andere Seite zuletzt geändert? Nur ihre Änderung zählt – die
 * eigene kennt man. Hinzugefügtes zuerst, dann Entferntes.
 */
export function changeLines(change: LastChange | null | undefined, me: string): ChangeLine[] {
  if (!change || change.by === me) return [];
  const side = (i: ChangeItem) => (i.from_user_id === me ? "du gibst" : "du bekommst");
  return [
    ...(change.added ?? []).map((i) => ({ kind: "add" as const, text: `+ ${label(i)} (${side(i)})` })),
    ...(change.removed ?? []).map((i) => ({ kind: "remove" as const, text: `− ${label(i)} (${side(i)})` })),
  ];
}

const sameCard = (a: { scryfall_id?: string | null; foil?: boolean | null; from_user_id: string }, b: ChangeItem) =>
  !!a.scryfall_id && a.scryfall_id === b.scryfall_id && !!a.foil === !!b.foil && a.from_user_id === b.from_user_id;

/** Hat die andere Seite diese Karte zuletzt hinzugefügt? (Markierung „neu“) */
export function isFresh(item: { scryfall_id?: string | null; foil?: boolean | null; from_user_id: string }, change: LastChange | null | undefined, me: string): boolean {
  if (!change || change.by === me) return false;
  return (change.added ?? []).some((a) => sameCard(item, a));
}

/** Von der anderen Seite zuletzt entfernte Karten, die nicht wieder im Trade sind */
export function removedByOther<T extends { scryfall_id?: string | null; foil?: boolean | null; from_user_id: string }>(
  change: LastChange | null | undefined,
  me: string,
  current: T[],
): ChangeItem[] {
  if (!change || change.by === me) return [];
  return (change.removed ?? []).filter((r) => !current.some((c) => sameCard(c, r)));
}

export type Tone = "ok" | "ask" | "warn";

/**
 * Sprechende Verfügbarkeit statt Kürzeln (⇄, „frei“):
 * angeboten → „X bietet sie zum Tausch an“; nicht angeboten → Hinweis, dass
 * man nachfragen muss; steckt in einem Deck → Warnung.
 */
export function availability(c: { for_trade?: boolean | null; inDecks?: number; quantity?: number | null }, owner: string | null): { text: string; tone: Tone } {
  const mine = owner === null;
  const qty = Math.max(1, c.quantity ?? 1);
  const decks = c.inDecks ?? 0;
  if (decks >= qty) return { text: mine ? "Steckt in deinem Deck – dort fehlt sie nach dem Tausch" : `${owner} spielt sie in einem Deck`, tone: "warn" };
  if (c.for_trade) return { text: mine ? "Du bietest sie zum Tausch an" : `${owner} bietet sie zum Tausch an`, tone: "ok" };
  return { text: mine ? "Nicht zum Tausch angeboten – steckt aber in keinem Deck" : "Nicht zum Tausch angeboten – nur auf Nachfrage", tone: "ask" };
}

/** Spalten der eigenen Sammlung für Trade-Auswahl, Smart Match und Filter */
export const PICK_COLS =
  "id, scryfall_id, name, name_de, image_url, foil, quantity, price_eur, price_eur_foil, set_code, for_trade, rarity, type_line, colors, color_identity, cmc, oracle_text, created_at";

export type PickCard = { id: string; name: string; for_trade?: boolean | null; quantity: number; inDecks?: number };

/**
 * Kartenauswahl für den Trade: Karten, deren Exemplare alle in Decks oder
 * Side Decks stecken, fallen weg (außer `withDecks`). Sortiert: gesucht
 * (Wunschliste) → zum Tausch angeboten → Rest, je alphabetisch (mit
 * `keepOrder` in der Reihenfolge der Eingabe).
 */
export function pickOrder<T extends PickCard>(cards: T[], wanted: (c: T) => boolean, withDecks = false, keepOrder = false): T[] {
  return cards
    .filter((c) => withDecks || isFree(c))
    .map((c, i) => ({ c, i, rank: (wanted(c) ? 0 : 2) + (c.for_trade ? 0 : 1) + (isFree(c) ? 0 : 4) }))
    .sort((a, b) => a.rank - b.rank || (keepOrder ? a.i - b.i : a.c.name.localeCompare(b.c.name, "de")))
    .map((x) => x.c);
}

/** Mindestens ein Exemplar steckt in keinem Deck/Side Deck */
export const isFree = (c: PickCard) => (c.inDecks ?? 0) < Math.max(1, c.quantity);

/** Bilanz aus Sicht des Nutzers; ±1 € gilt als ausgeglichen */
export function balance(get: number, give: number): { diff: number; fair: boolean; getPct: number } {
  const diff = Math.round((get - give) * 100) / 100;
  const total = get + give;
  return { diff, fair: Math.abs(diff) < 1, getPct: total > 0 ? Math.round((get / total) * 100) : 50 };
}

/** Genitiv für Namen: „Lukas’ Sammlung“, „Maras Sammlung“ */
export const genitive = (name: string) => (/[sßxz]$/i.test(name) ? `${name}’` : `${name}s`);
