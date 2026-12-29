// KI-Decks: Auswahl des Kartenpools und Prüfung der KI-Antwort (rein, getestet).
import { isLand } from "@/lib/cardRoles";
import { copyLimit } from "@/lib/commanderLegality";
import { SIDEBOARD_MAX, type DeckFormat } from "@/lib/deckFormats";

export const BASIC_LANDS = new Set(["plains", "island", "swamp", "mountain", "forest", "wastes"]);
const BASIC_OF: Record<string, string> = { W: "Plains", U: "Island", B: "Swamp", R: "Mountain", G: "Forest" };
const COLORS = ["W", "U", "B", "R", "G"];

export type PoolCard = {
  name: string;
  scryfall_id: string | null;
  image_url: string | null;
  type_line: string | null;
  cmc: number | null;
  colors: string[] | null;
  color_identity: string[] | null;
  oracle_text: string | null;
  /** mindestens ein eigenes Exemplar ist Uncommon (Pauper Commander) */
  uncommon: boolean;
  quantity: number;
  available: number;
};

export type AiCard = Pick<PoolCard, "name" | "scryfall_id" | "image_url" | "type_line" | "cmc" | "colors"> & {
  quantity: number;
  category: string;
};

export const isBasic = (name: string) => BASIC_LANDS.has(name.toLowerCase());

export function fitsColors(card: Pick<PoolCard, "colors" | "color_identity">, colors: string[]): boolean {
  return (card.color_identity ?? card.colors ?? []).every((c) => colors.includes(c));
}

/** Kommt die Karte in diesem Format als Commander infrage? */
export function canLead(card: { type_line: string | null; oracle_text?: string | null; uncommon?: boolean }, format: DeckFormat): boolean {
  const type = (card.type_line ?? "").split(" // ")[0];
  if (format.key === "paupercommander") return /\bCreature\b/.test(type) && !!card.uncommon;
  if (/can be your commander/i.test(card.oracle_text ?? "")) return true;
  const walkers = format.key === "brawl" || format.key === "standardbrawl";
  return /\bLegendary\b/.test(type) && (/\bCreature\b/.test(type) || (walkers && /\bPlaneswalker\b/.test(type)));
}

/** Zwei Farben, in denen am meisten spielbare Karten (je bis zu 4 Kopien) frei sind. */
export function bestColors(pool: PoolCard[]): string[] {
  const spells = pool.filter((c) => !isLand(c) && (c.color_identity ?? c.colors ?? []).length > 0);
  let best = { pair: ["W", "U"], score: -1 };
  for (let i = 0; i < COLORS.length; i++) {
    for (let j = i + 1; j < COLORS.length; j++) {
      const pair = [COLORS[i], COLORS[j]];
      const score = spells.reduce((sum, c) => sum + (fitsColors(c, pair) ? Math.min(c.available, 4) : 0), 0);
      if (score > best.score) best = { pair, score };
    }
  }
  // Eine Farbe ohne eigene Karten bringt nichts – dann lieber einfarbig
  const useful = best.pair.filter((c) => spells.some((s) => (s.color_identity ?? s.colors ?? []).includes(c) && fitsColors(s, best.pair)));
  return useful.length ? useful : best.pair;
}

/** Wie viele Kopien einer Karte ins Deck dürfen (Besitz, Format, Vintage-Beschränkung). */
export function maxCopies(card: PoolCard, status?: string): number {
  return Math.min(card.available, status === "restricted" ? 1 : copyLimit(card, 4));
}

type Pick_ = { name: string; quantity?: number; category?: string };

const toCard = (c: PoolCard, quantity: number, category: string): AiCard => ({
  name: c.name,
  scryfall_id: c.scryfall_id,
  image_url: c.image_url,
  type_line: c.type_line,
  cmc: c.cmc,
  colors: c.colors,
  quantity,
  category,
});

const total = (cards: AiCard[]) => cards.reduce((s, c) => s + c.quantity, 0);
const wanted = (p: Pick_) => Math.max(1, Math.floor(Number(p.quantity) || 1));

/**
 * KI-Antwort für ein 60-Karten-Deck auf das Erlaubte zurechtstutzen: nur Karten
 * aus dem Pool, Kopien über Deck + Sideboard begrenzt, 60 + 15 Karten.
 * Standardländer gelten als vorhanden und füllen bis 60 auf (höchstens 27 Länder).
 */
export function buildConstructed(
  main: Pick_[],
  side: Pick_[],
  pool: PoolCard[],
  colors: string[],
  statusOf: (card: PoolCard) => string | undefined = () => undefined,
  size = 60,
): { cards: AiCard[]; sideboard: AiCard[]; addedLands: number } {
  const byName = new Map(pool.map((c) => [c.name.toLowerCase(), c]));
  const used = new Map<string, number>();
  const cards: AiCard[] = [];
  const sideboard: AiCard[] = [];

  const addBasic = (name: string, quantity: number) => {
    const prev = cards.find((c) => c.name === name);
    if (prev) {
      prev.quantity += quantity;
      return;
    }
    const own = byName.get(name.toLowerCase());
    cards.push({
      ...(own ? toCard(own, quantity, "Land") : { name, scryfall_id: null, image_url: null, cmc: 0, colors: [], quantity, category: "Land" }),
      type_line: own?.type_line ?? "Basic Land",
    });
  };

  const take = (list: AiCard[], p: Pick_, room: number) => {
    const key = p?.name?.toLowerCase();
    if (!key || room <= 0) return;
    if (isBasic(key)) {
      const name = colors.map((c) => BASIC_OF[c]).find((n) => n.toLowerCase() === key);
      if (list === cards && name) addBasic(name, Math.min(wanted(p), room));
      return;
    }
    const card = byName.get(key);
    if (!card) return;
    const quantity = Math.min(wanted(p), room, maxCopies(card, statusOf(card)) - (used.get(key) ?? 0));
    if (quantity < 1) return;
    used.set(key, (used.get(key) ?? 0) + quantity);
    const prev = list.find((c) => c.name === card.name);
    if (prev) prev.quantity += quantity;
    else list.push(toCard(card, quantity, isLand(card) ? "Land" : p.category ?? "Sonstiges"));
  };

  for (const p of main ?? []) take(cards, p, size - total(cards));

  // Auffüllen: Standardländer im Verhältnis der Farben im Deck
  const lands = total(cards.filter((c) => c.category === "Land"));
  const addedLands = Math.max(0, Math.min(size - total(cards), 27 - lands));
  if (addedLands > 0 && colors.length) {
    const share = colors.map((c) => cards.reduce((s, k) => s + ((k.colors ?? []).includes(c) ? k.quantity : 0), 0));
    const weight = share.some(Boolean) ? share : colors.map(() => 1);
    const last = weight.reduce((l, w, i) => (w ? i : l), 0);
    const sum = weight.reduce((a, b) => a + b, 0);
    let left = addedLands;
    colors.forEach((c, i) => {
      const n = i === last ? left : Math.min(left, Math.round((addedLands * weight[i]) / sum));
      if (n > 0 && BASIC_OF[c]) addBasic(BASIC_OF[c], n);
      left -= n;
    });
  }

  for (const p of side ?? []) take(sideboard, p, SIDEBOARD_MAX - total(sideboard));
  return { cards, sideboard, addedLands: colors.length ? addedLands : 0 };
}
