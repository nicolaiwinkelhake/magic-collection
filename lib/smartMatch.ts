// Smart Match (rein, getestet): Für einen Freund einen Tausch-Vorschlag
// berechnen. Du bekommst Karten von deiner Wunschliste, die er hat; er
// bekommt Karten von seiner Wunschliste, die du hast. Karten, deren
// Exemplare alle in Decks oder Side Decks stecken, werden nicht
// vorgeschlagen. Zum Tausch markierte Karten kommen zuerst, freie danach.
// Die Vorauswahl ist möglichst wertmäßig ausgeglichen.

import { cardKey } from "@/lib/wishlistMatch";
import { availability, genitive, type Tone } from "@/lib/tradeView";

export type MatchCard = {
  id: string;
  name: string;
  scryfall_id?: string | null;
  foil: boolean;
  quantity: number;
  price_eur: number | null;
  price_eur_foil: number | null;
  for_trade?: boolean | null;
  /** Exemplare in Decks/Side Decks */
  inDecks?: number;
};

export type MatchWish = { name: string; scryfall_id?: string | null };

export type MatchSide = "get" | "give";

export type Candidate<T extends MatchCard = MatchCard> = {
  /** eindeutig je Exemplar: "get:<card.id>:<n>" */
  key: string;
  side: MatchSide;
  card: T;
  /** Wert eines Exemplars (Foil-Preis bei Foil) */
  value: number;
  forTrade: boolean;
  /** Warum vorgeschlagen? „Steht auf deiner Wunschliste“ */
  why: string;
  /** Verfügbarkeit im Klartext */
  avail: { text: string; tone: Tone };
};

export type MatchSuggestion<T extends MatchCard = MatchCard> = {
  get: Candidate<T>[];
  give: Candidate<T>[];
  /** Vorauswahl (Schlüssel der Kandidaten) */
  selected: string[];
  /** Treffer, die nur in Decks/Side Decks stecken (nicht vorgeschlagen) */
  skippedGet: number;
  skippedGive: number;
};

/** Marktwert eines Exemplars – wie basketValue */
export function unitValue(c: Pick<MatchCard, "foil" | "price_eur" | "price_eur_foil">): number {
  return (c.foil ? c.price_eur_foil ?? c.price_eur : c.price_eur ?? c.price_eur_foil) ?? 0;
}

const freeCopies = (c: MatchCard) => Math.max(0, Math.max(1, c.quantity) - (c.inDecks ?? 0));

/** Kandidaten-Reihenfolge: zum Tausch angeboten → frei; je teuer zuerst, dann Name */
const byPriority = <T extends MatchCard>(a: Candidate<T>, b: Candidate<T>) =>
  Number(b.forTrade) - Number(a.forTrade) || b.value - a.value || a.card.name.localeCompare(b.card.name, "de");

/**
 * Kandidaten einer Seite: Karten aus `cards`, die auf `wishes` stehen
 * (Abgleich über die Vorderseite). Je Wunscheintrag ein Exemplar – steht
 * eine Karte zweimal auf der Liste, werden bis zu zwei vorgeschlagen.
 * Unter mehreren Einträgen gewinnt: zum Tausch angeboten, gewünschter Druck,
 * günstiger.
 */
export function candidates<T extends MatchCard>(
  side: MatchSide,
  cards: T[],
  wishes: MatchWish[],
  friendName: string,
): { list: Candidate<T>[]; skipped: number } {
  const wanted = new Map<string, { n: number; prints: Set<string> }>();
  for (const w of wishes) {
    const k = cardKey(w.name);
    const e = wanted.get(k) ?? { n: 0, prints: new Set<string>() };
    e.n += 1;
    if (w.scryfall_id) e.prints.add(String(w.scryfall_id));
    wanted.set(k, e);
  }
  const byKey = new Map<string, T[]>();
  for (const c of cards) {
    const k = cardKey(c.name);
    if (!wanted.has(k)) continue;
    const l = byKey.get(k);
    if (l) l.push(c);
    else byKey.set(k, [c]);
  }

  const owner = side === "get" ? friendName : null;
  const why = side === "get" ? "Steht auf deiner Wunschliste" : `Steht auf ${genitive(friendName)} Wunschliste`;
  const list: Candidate<T>[] = [];
  let skipped = 0;
  for (const [k, entries] of byKey) {
    const w = wanted.get(k)!;
    const usable = entries
      .filter((c) => freeCopies(c) > 0)
      .sort(
        (a, b) =>
          Number(!!b.for_trade) - Number(!!a.for_trade) ||
          Number(w.prints.has(String(b.scryfall_id))) - Number(w.prints.has(String(a.scryfall_id))) ||
          unitValue(a) - unitValue(b),
      );
    if (!usable.length) {
      skipped += 1;
      continue;
    }
    let left = w.n;
    for (const c of usable) {
      for (let i = 0; i < freeCopies(c) && left > 0; i++, left--) {
        list.push({
          key: `${side}:${c.id}:${i}`,
          side,
          card: c,
          value: unitValue(c),
          forTrade: !!c.for_trade,
          why,
          avail: availability(c, owner),
        });
      }
      if (left <= 0) break;
    }
  }
  return { list: list.sort(byPriority), skipped };
}

type Unit = { key: string; value: number; forTrade: boolean };

const EPS = 0.005;

/**
 * Möglichst ausgeglichene Vorauswahl. Für jeden Startpunkt (je Seite die
 * ersten Kandidaten) wird gierig aufgefüllt: Die leichtere Seite bekommt die
 * Karte, die die Differenz am meisten verkleinert – zuerst unter den
 * Tauschkarten, erst dann unter freien Karten. Ist die Bilanz ausgeglichen,
 * kommen weitere Paare aus Tauschkarten dazu, solange sie es bleibt.
 * Gewinner: großer gemeinsamer Wert bei kleiner Differenz; freie Karten
 * zählen dabei nur halb.
 * Ist eine Seite leer, gibt es keine Vorauswahl.
 */
export function preselect(get: Unit[], give: Unit[], tolerance = 1): string[] {
  if (!get.length || !give.length) return [];
  const prio = (a: Unit, b: Unit) => Number(b.forTrade) - Number(a.forTrade) || b.value - a.value;
  const G = [...get].sort(prio);
  const V = [...give].sort(prio);

  const run = (seed: Unit, seedSide: "get" | "give") => {
    const sel = new Set<string>([seed.key]);
    let g = seedSide === "get" ? seed.value : 0;
    let v = seedSide === "give" ? seed.value : 0;
    for (let guard = 0; guard < G.length + V.length; guard++) {
      const diff = g - v;
      // 1) leichtere Seite auffüllen
      if (Math.abs(diff) > EPS) {
        const lighterGet = diff < 0;
        const pool = (lighterGet ? G : V).filter((u) => !sel.has(u.key));
        let pick: Unit | null = null;
        for (const tier of [true, false]) {
          let best: { u: Unit; d: number } | null = null;
          for (const u of pool) {
            if (u.forTrade !== tier) continue;
            const d = Math.abs(lighterGet ? diff + u.value : diff - u.value);
            if (d < Math.abs(diff) - EPS && (!best || d < best.d - EPS || (Math.abs(d - best.d) <= EPS && u.value > best.u.value))) best = { u, d };
          }
          if (best) {
            pick = best.u;
            break;
          }
        }
        if (pick) {
          sel.add(pick.key);
          if (lighterGet) g += pick.value;
          else v += pick.value;
          continue;
        }
      }
      // 2) Paar aus Tauschkarten, das die Bilanz hält
      const limit = Math.max(Math.abs(diff), tolerance);
      let pair: { a: Unit; b: Unit; d: number } | null = null;
      for (const a of G) {
        if (sel.has(a.key) || !a.forTrade) continue;
        for (const b of V) {
          if (sel.has(b.key) || !b.forTrade) continue;
          const d = Math.abs(diff + a.value - b.value);
          if (d > limit + EPS) continue;
          if (!pair || a.value + b.value > pair.a.value + pair.b.value + EPS || (Math.abs(a.value + b.value - pair.a.value - pair.b.value) <= EPS && d < pair.d)) pair = { a, b, d };
        }
      }
      if (!pair) break;
      sel.add(pair.a.key);
      sel.add(pair.b.key);
      g += pair.a.value;
      v += pair.b.value;
    }
    // freie (nicht angebotene) Karten zählen nur halb – Tauschkarten zuerst
    const freeValue = [...G, ...V].filter((u) => sel.has(u.key) && !u.forTrade).reduce((s, u) => s + u.value, 0);
    const score = 2 * Math.min(g, v) - 3 * Math.abs(g - v) - 0.5 * freeValue;
    return { sel, score, g, v };
  };

  const SEEDS = 10;
  let best: ReturnType<typeof run> | null = null;
  for (const [list, side] of [
    [G, "get"],
    [V, "give"],
  ] as const) {
    for (const seed of list.slice(0, SEEDS)) {
      const r = run(seed, side);
      if (!best || r.score > best.score + EPS) best = r;
    }
  }
  if (!best || best.g <= 0 || best.v <= 0) return [];
  return [...G, ...V].filter((u) => best!.sel.has(u.key)).map((u) => u.key);
}

/** Vorschlag für einen Freund */
export function smartMatch<T extends MatchCard>(input: {
  friendName: string;
  /** eigene Sammlung (mit inDecks) */
  mine: T[];
  /** Sammlung des Freundes (mit inDecks) – leer, wenn nicht freigegeben */
  theirs: T[];
  myWishes: MatchWish[];
  theirWishes: MatchWish[];
}): MatchSuggestion<T> {
  const g = candidates("get", input.theirs, input.myWishes, input.friendName);
  const v = candidates("give", input.mine, input.theirWishes, input.friendName);
  return { get: g.list, give: v.list, selected: preselect(g.list, v.list), skippedGet: g.skipped, skippedGive: v.skipped };
}

/** Summen einer Auswahl */
export function selectionSums(s: Pick<MatchSuggestion, "get" | "give">, selected: Iterable<string>): { get: number; give: number; getN: number; giveN: number } {
  const on = new Set(selected);
  const pick = (l: Candidate[]) => l.filter((c) => on.has(c.key));
  const sum = (l: Candidate[]) => Math.round(l.reduce((s, c) => s + c.value, 0) * 100) / 100;
  const g = pick(s.get);
  const v = pick(s.give);
  return { get: sum(g), give: sum(v), getN: g.length, giveN: v.length };
}

/** Ausgewählte Exemplare je Sammlungseintrag zusammenfassen (für den Trade-Korb) */
export function selectionBasket<T extends MatchCard>(list: Candidate<T>[], selected: Iterable<string>): Array<{ card: T; qty: number }> {
  const on = new Set(selected);
  const out = new Map<string, { card: T; qty: number }>();
  for (const c of list) {
    if (!on.has(c.key)) continue;
    const e = out.get(c.card.id);
    if (e) e.qty += 1;
    else out.set(c.card.id, { card: c.card, qty: 1 });
  }
  return Array.from(out.values());
}

/** Reihenfolge der Freunde: beidseitige Treffer zuerst, dann nach Wert der Vorauswahl, dann Anzahl Treffer */
export function rankFriends<F extends { suggestion: MatchSuggestion }>(rows: F[]): F[] {
  const key = (r: F) => {
    const s = selectionSums(r.suggestion, r.suggestion.selected);
    return { both: r.suggestion.get.length > 0 && r.suggestion.give.length > 0, val: s.get + s.give, n: r.suggestion.get.length + r.suggestion.give.length };
  };
  return rows
    .map((r) => ({ r, k: key(r) }))
    .sort((a, b) => Number(b.k.both) - Number(a.k.both) || b.k.val - a.k.val || b.k.n - a.k.n)
    .map((x) => x.r);
}
