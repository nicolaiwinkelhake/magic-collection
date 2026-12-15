// Ähnliche Karten aus der eigenen Sammlung zu einem Wunsch (rein, getestet).
//
// Ähnlich heißt hier: erfüllt dieselbe Aufgabe im Deck. Bestimmt wird das
// nachvollziehbar aus
//   1. Funktion – Scryfall-Rollen aus dem Cache `card_roles` (falls bekannt)
//      plus eigene Oracle-Text-Muster (Removal, Counterspell, Ramp, …),
//   2. Farbidentität – der Ersatz muss in dieselben Decks passen (liegt
//      innerhalb der Identität des Wunsches),
//   3. Kartentyp (Spontanzauber bleibt Spontanzauber) und
//   4. Manawert (gleich oder ±1 bevorzugt).
// Jeder Treffer bekommt eine Klartext-Begründung („Auch ein Counterspell für
// 2 Mana“) und Details („Spontanzauber wie gewünscht · 1 Mana günstiger“).

import { isLand, type CardRole } from "@/lib/cardRoles";
import { withinIdentity } from "@/lib/colorIdentity";

export type CardFunction = CardRole | "tokens" | "fixing" | "flicker" | "copy";

export type SimilarInput = {
  name: string;
  type_line: string | null;
  oracle_text: string | null;
  cmc: number | null;
  color_identity: string[] | null;
};

// --- Funktion aus dem Oracle-Text ----------------------------------------

const PATTERNS: Array<[CardFunction, RegExp[]]> = [
  [
    "counter",
    [/\bcounter target (?:\w+ )*?(?:spell|ability)/, /\bcounter (?:it|that spell|up to \w+ target spells?)\b/],
  ],
  [
    "wipe",
    [
      /\b(?:destroy|exile) all (?:other )?(?:\w+ )*?(?:creatures|permanents|artifacts|enchantments|planeswalkers)\b/,
      /\ball (?:other )?creatures get -\d+\/-\d+/,
      /\beach creature gets -\d+\/-\d+/,
      /deals? (?:\d+|x) damage to each (?:other )?creature/,
      /\breturn all (?:nonland )?(?:\w+ )*?(?:creatures|permanents) to (?:their|its) owners?'? hands?/,
      /\beach (?:player|opponent) sacrifices (?:all|each)\b/,
    ],
  ],
  [
    "removal",
    [
      /\b(?:destroy|exile) (?:up to \w+ )?(?:another )?target (?:(?:non\w+|attacking|blocking|tapped|untapped|white|blue|black|red|green|colored|multicolored),? (?:or )?)*(?:creature|artifact|enchantment|planeswalker|permanent|battle|land)\b/,
      /deals? (?:\d+|x) damage to (?:any target|target (?:attacking |blocking )?(?:creature|planeswalker))/,
      /\btarget creature (?:an opponent controls )?gets -(?:\d+|x)\/-(?:\d+|x)/,
      /\breturn target (?:nonland )?(?:creature|permanent|artifact|enchantment)[^.]*? to (?:its|their) owner'?s? hand/,
      /\b(?:target|each) (?:player|opponent) sacrifices (?:a|an|one|two) (?:creature|permanent|artifact|enchantment|planeswalker)/,
      /\bput target (?:nonland )?(?:creature|permanent)[^.]*? on (?:the )?(?:top|bottom) of (?:its|their) owner'?s? library/,
    ],
  ],
  [
    "ramp",
    [
      /\badd (?:\{[wubrgcx]\})+/,
      /\badd (?:one|two|three|x) mana\b/,
      /\badd [^.]*?mana of any (?:one )?(?:color|type)\b/,
      /\bsearch your library for (?:up to \w+ )?(?:a |an )?(?:basic )?(?:\w+ )?land cards?[^.]*?onto the battlefield/,
      /\bput (?:a|up to \w+) land cards? from your hand onto the battlefield/,
      /\bcreate (?:a|an|one|two|three|x) treasure tokens?/,
    ],
  ],
  [
    "draw",
    [
      /(?<!would )\bdraws? (?:a|an|one|two|three|four|five|seven|x|that many) (?:additional )?cards?\b/,
      /\bdraws? cards equal to\b/,
      /\bput (?:one|two|\w+) of (?:them|those cards) into your hand\b/,
    ],
  ],
  [
    "tutor",
    [/\bsearch your library for (?:a|an|one|two|three|up to \w+|any number of) (?!(?:basic )?(?:\w+ )?land\b)(?:[^.]*?)card/],
  ],
  [
    "protection",
    [
      /(?:creatures|permanents) you control (?:gain|have)[^.]*?(?:hexproof|indestructible|shroud|protection from)/,
      /target (?:creature|permanent) you control (?:gains|has)[^.]*?(?:hexproof|indestructible|shroud|protection from)/,
      /(?:equipped|enchanted) creature (?:has|gets [^.]*? and has)[^.]*?(?:hexproof|indestructible|shroud|protection from)/,
      /\bphase out\b/,
    ],
  ],
  [
    "recursion",
    [/\breturn [^.]*?\bcards?\b[^.]*? from your graveyard to (?:your hand|the battlefield)/, /\bfrom your graveyard (?:to|onto) (?:your hand|the battlefield)/],
  ],
  ["tokens", [/\bcreate (?:[^.]*?)creature tokens?\b/]],
  [
    "flicker",
    [/\bexile [^.]*?target[^.]*?(?:\.\s*|,\s*)(?:then )?return (?:it|that card|them|those cards|the exiled cards?)[^.]*? to the battlefield/],
  ],
  [
    "copy",
    [
      /\bcopy target (?:instant|sorcery|spell|activated|triggered|creature|permanent|artifact)/,
      /\btokens? that's a copy of\b/,
      /\benters?(?: the battlefield)? as a copy of\b/,
      /\bbecomes? a copy of\b/,
    ],
  ],
];

const REMOVAL = PATTERNS.find(([f]) => f === "removal")![1];

/** Was eine Land-Karte tut: mehrere Farben oder beliebige Farbe → Fixing */
function landFunctions(oracle: string, identity: string[]): CardFunction[] {
  if (/mana of any (?:one )?color/.test(oracle) || identity.length >= 2) return ["fixing"];
  return [];
}

function oracleOf(card: Pick<SimilarInput, "oracle_text" | "name">): string {
  // Kartenname im Text („Counterspell deals …“) stört die Muster nicht, wird
  // aber durch ~ ersetzt, damit „target creature“ im Namen nichts auslöst.
  // Erinnerungstext in Klammern („Cycling … Draw a card.“) zählt nicht
  const text = (card.oracle_text ?? "").toLowerCase().replace(/\([^)]*\)/g, "");
  const name = card.name.split(" // ")[0].toLowerCase();
  return name ? text.split(name).join("~") : text;
}

/** Funktionen einer Karte: Scryfall-Rollen (falls bekannt) ∪ Oracle-Muster. */
export function cardFunctions(card: SimilarInput, roles?: CardRole[] | null): CardFunction[] {
  const oracle = oracleOf(card);
  if (isLand(card)) return landFunctions(oracle, card.color_identity ?? []);
  const out = new Set<CardFunction>(roles ?? []);
  for (const [fn, res] of PATTERNS) if (res.some((re) => re.test(oracle))) out.add(fn);
  // Ein Board Wipe ist nicht zusätzlich „Removal“, nur weil er Kreaturen zerstört
  if (out.has("wipe") && !(roles ?? []).includes("removal") && !REMOVAL.some((re) => re.test(oracle))) out.delete("removal");
  // Blinken eigener Karten ist kein Removal
  if (out.has("flicker") && !(roles ?? []).includes("removal")) out.delete("removal");
  return ORDER.filter((f) => out.has(f));
}

const ORDER: CardFunction[] = ["counter", "wipe", "removal", "ramp", "fixing", "draw", "tutor", "protection", "recursion", "flicker", "copy", "tokens"];

/** Was trifft Removal? (für feinere Ähnlichkeit: Kreaturen-Removal ≠ Artefakt-Removal) */
export function removalTargets(card: Pick<SimilarInput, "oracle_text" | "name">): Set<string> {
  const oracle = oracleOf(card);
  const out = new Set<string>();
  const re = /\b(?:destroy|exile|return|damage to|sacrifices?|put) [^.]*?(creature|artifact|enchantment|planeswalker|permanent|land|any target)/g;
  for (const m of Array.from(oracle.matchAll(re))) {
    const t = m[1];
    if (t === "permanent") ["creature", "artifact", "enchantment", "planeswalker"].forEach((x) => out.add(x));
    else if (t === "any target") ["creature", "planeswalker"].forEach((x) => out.add(x));
    else out.add(t);
  }
  return out;
}

// --- Kartentyp ------------------------------------------------------------

const MAIN_TYPES: Array<[RegExp, string]> = [
  [/\bLand\b/, "Land"],
  [/\bCreature\b/, "Kreatur"],
  [/\bPlaneswalker\b/, "Planeswalker"],
  [/\bBattle\b/, "Schlacht"],
  [/\bInstant\b/, "Spontanzauber"],
  [/\bSorcery\b/, "Hexerei"],
  [/\bArtifact\b/, "Artefakt"],
  [/\bEnchantment\b/, "Verzauberung"],
];

export function mainType(typeLine: string | null): string | null {
  const front = (typeLine ?? "").split(" // ")[0];
  return MAIN_TYPES.find(([re]) => re.test(front))?.[1] ?? null;
}

// --- Klartext ---------------------------------------------------------------

const PHRASE: Record<CardFunction, string> = {
  counter: "ein Counterspell",
  wipe: "ein Board Wipe",
  removal: "Removal",
  ramp: "Ramp",
  fixing: "ein Land für mehrere Farben",
  draw: "Kartenvorteil",
  tutor: "ein Tutor",
  protection: "Schutz",
  recursion: "Rekursion",
  tokens: "ein Spielstein-Erzeuger",
  flicker: "ein Blink-Effekt",
  copy: "ein Kopier-Effekt",
};

export const FUNCTION_LABEL: Record<CardFunction, string> = {
  counter: "Counterspell",
  wipe: "Board Wipe",
  removal: "Removal",
  ramp: "Ramp",
  fixing: "Fixing",
  draw: "Kartenvorteil",
  tutor: "Tutor",
  protection: "Schutz",
  recursion: "Rekursion",
  tokens: "Spielsteine",
  flicker: "Blinken",
  copy: "Kopieren",
};

function joinDe(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} und ${parts[parts.length - 1]}`;
}

/** „Auch ein Counterspell für 2 Mana“ */
export function reasonText(shared: CardFunction[], cand: Pick<SimilarInput, "cmc" | "type_line">): string {
  const what = joinDe(shared.slice(0, 2).map((f) => PHRASE[f]));
  if (isLand(cand)) return `Auch ${what}`;
  return `Auch ${what} für ${cand.cmc ?? 0} Mana`;
}

function manaDetail(diff: number): string | null {
  if (diff === 0) return "gleicher Manawert";
  const n = Math.abs(diff);
  return `${n} Mana ${diff < 0 ? "günstiger" : "teurer"}`;
}

// --- Bewertung ----------------------------------------------------------------

export type SimilarMatch<T> = {
  card: T;
  score: number;
  shared: CardFunction[];
  /** Klartext: „Auch ein Counterspell für 2 Mana“ */
  reason: string;
  /** Kurze Zusätze: „Spontanzauber wie gewünscht“, „1 Mana günstiger“, „gleiche Farben“ */
  details: string[];
};

export type SimilarOptions = {
  /** Scryfall-Rollen je (englischem) Kartennamen, z. B. aus card_roles */
  roles?: Map<string, CardRole[]>;
  /** höchstens so viele Treffer je Wunsch */
  limit?: number;
  /** Mindestpunktzahl (Standard 40) */
  minScore?: number;
  /** Abzug für Karten, die schon in Decks stecken (Name → true) */
  busy?: (card: SimilarInput) => boolean;
};

const MAX_CMC_DIFF = 3;

const sameKey = (a: string, b: string) => a.split(" // ")[0].trim().toLowerCase() === b.split(" // ")[0].trim().toLowerCase();

type Prepared<T> = { card: T; fns: CardFunction[]; type: string | null; targets: Set<string> | null };

function prepare<T extends SimilarInput>(card: T, roles?: Map<string, CardRole[]>): Prepared<T> {
  const fns = cardFunctions(card, roles?.get(card.name));
  return { card, fns, type: mainType(card.type_line), targets: fns.includes("removal") ? removalTargets(card) : null };
}

function scorePair<T extends SimilarInput>(wish: Prepared<SimilarInput>, cand: Prepared<T>, busy?: (c: SimilarInput) => boolean): SimilarMatch<T> | null {
  const w = wish.card;
  const c = cand.card;
  if (sameKey(w.name, c.name)) return null;
  const shared = wish.fns.filter((f) => cand.fns.includes(f));
  if (!shared.length) return null;
  // Länder nur durch Länder ersetzen und umgekehrt
  if (isLand(w) !== isLand(c)) return null;

  const wId = w.color_identity ?? [];
  const cId = c.color_identity ?? [];
  if (!withinIdentity(cId, wId)) return null;

  const wLand = isLand(w);
  const diff = wLand ? 0 : (c.cmc ?? 0) - (w.cmc ?? 0);
  if (Math.abs(diff) > MAX_CMC_DIFF) return null;

  let score = 40 * (shared.length / wish.fns.length) + 10 * Math.min(shared.length, 2);
  const details: string[] = [];

  if (wish.type && wish.type === cand.type) {
    score += 15;
    if (!wLand) details.push(`${cand.type} wie gewünscht`);
  } else if (cand.type) {
    details.push(cand.type);
  }

  if (!wLand) {
    score += [15, 8, 0, -10][Math.abs(diff)];
    const m = manaDetail(diff);
    if (m) details.push(m);
  }

  const sameColors = cId.length === wId.length;
  if (sameColors) {
    score += 10;
    if (wId.length) details.push("gleiche Farben");
  } else if (!cId.length) {
    details.push("farblos – passt in jedes Deck");
  }

  // Removal: trifft der Ersatz dieselben Kartentypen?
  if (wish.targets && cand.targets && wish.targets.size && cand.targets.size) {
    const all = Array.from(wish.targets).every((t) => cand.targets!.has(t));
    const any = Array.from(wish.targets).some((t) => cand.targets!.has(t));
    score += all ? 10 : any ? 3 : -15;
  }

  if (busy?.(c)) score -= 8;

  return { card: c, score: Math.round(score), shared, reason: reasonText(shared, c), details };
}

/** Ähnliche Karten zu EINEM Wunsch, bester Treffer zuerst. */
export function similarCards<T extends SimilarInput>(wish: SimilarInput, collection: T[], opts: SimilarOptions = {}): SimilarMatch<T>[] {
  const w = prepare(wish, opts.roles);
  if (!w.fns.length) return [];
  return rank(collection.map((c) => scorePair(w, prepare(c, opts.roles), opts.busy)), opts);
}

function rank<T>(hits: Array<SimilarMatch<T> | null>, opts: SimilarOptions): SimilarMatch<T>[] {
  const min = opts.minScore ?? 40;
  return hits
    .filter((h): h is SimilarMatch<T> => !!h && h.score >= min)
    .sort((a, b) => b.score - a.score || String((a.card as { name?: string }).name).localeCompare(String((b.card as { name?: string }).name)))
    .slice(0, opts.limit ?? 5);
}

/**
 * Für viele Wünsche auf einmal: die Sammlung wird nur einmal vorbereitet und
 * nach Funktion indiziert. Ergebnis je Wunsch-Name (wie übergeben).
 */
export function similarForWishes<W extends SimilarInput, T extends SimilarInput>(
  wishes: W[],
  collection: T[],
  opts: SimilarOptions = {},
): Map<string, SimilarMatch<T>[]> {
  const byFn = new Map<CardFunction, Prepared<T>[]>();
  for (const c of collection) {
    const p = prepare(c, opts.roles);
    for (const f of p.fns) {
      const list = byFn.get(f);
      if (list) list.push(p);
      else byFn.set(f, [p]);
    }
  }
  const out = new Map<string, SimilarMatch<T>[]>();
  for (const wish of wishes) {
    if (out.has(wish.name)) continue;
    const w = prepare(wish as SimilarInput, opts.roles);
    if (!w.fns.length) continue;
    const seen = new Set<Prepared<T>>();
    const hits: Array<SimilarMatch<T> | null> = [];
    for (const f of w.fns)
      for (const p of byFn.get(f) ?? []) {
        if (seen.has(p)) continue;
        seen.add(p);
        hits.push(scorePair(w, p, opts.busy));
      }
    const ranked = rank(hits, opts);
    if (ranked.length) out.set(wish.name, ranked);
  }
  return out;
}

// --- Verfügbarkeit in der eigenen Sammlung (Klartext) ------------------------

export type OwnUse = { deckName: string; count: number; side?: boolean; test?: boolean };

const useName = (u: OwnUse) => (u.test ? `Testdeck ${u.deckName}` : u.side ? `Side Deck ${u.deckName}` : `Deck ${u.deckName}`);

/** „Frei in deiner Sammlung“, „Liegt in Deck Atraxa“, „1 von 2 liegt in Deck Atraxa“ */
export function ownAvailability(quantity: number, uses: OwnUse[]): { text: string; free: boolean } {
  const used = uses.reduce((s, u) => s + u.count, 0);
  if (!used) return { text: quantity > 1 ? `${quantity}× frei in deiner Sammlung` : "Frei in deiner Sammlung", free: true };
  const where = uses.length === 1 ? useName(uses[0]) : `${uses.length} Decks`;
  if (used >= quantity) return { text: `Liegt in ${where}`, free: false };
  return { text: `${quantity - used} von ${quantity} frei · Rest in ${where}`, free: true };
}
