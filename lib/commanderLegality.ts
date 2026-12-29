// Legalität eines Decks (rein, getestet) – für alle Formate aus
// lib/deckFormats.ts. Geprüft werden: genaue Deckgröße inkl. Commander, gültige(r)
// Commander (auch Partner-Paare und Background), jede Karte nur einmal
// (außer Standardländern und Karten mit eigener Ausnahme), Farbidentität
// und der Kartenpool samt Bannliste. Decks ohne Commander: checkConstructed.

import { unionIdentity, withinIdentity } from "@/lib/colorIdentity";
import { SIDEBOARD_MAX, deckFormat, type DeckFormat, type DeckFormatKey } from "@/lib/deckFormats";

export type LegalityCard = {
  name: string;
  type_line: string | null;
  oracle_text: string | null;
  colors: string[] | null;
  color_identity?: string[] | null;
  is_commander: boolean;
};

export type LegalityCheck = {
  key: "size" | "commander" | "singleton" | "identity" | "banned" | "pool" | "restricted" | "side";
  label: string;
  ok: boolean;
  /** kurze Erklärung, was nicht passt (oder dass es passt) */
  detail: string;
  /** betroffene Karten */
  cards?: string[];
};

/** Status je Kartenname im Format; fehlende Namen gelten als erlaubt. */
export type CardPool = Map<string, string>;

export type LegalityResult = { legal: boolean; checks: LegalityCheck[] };

const front = (s: string | null | undefined) => (s ?? "").split(" // ")[0];
const text = (c: Pick<LegalityCard, "oracle_text">) => c.oracle_text ?? "";

export function isBasicLand(c: Pick<LegalityCard, "type_line">): boolean {
  return /\bBasic\b/.test(front(c.type_line)) && /\bLand\b/.test(front(c.type_line));
}

/** Höchstzahl gleichnamiger Karten (Infinity = beliebig viele); base = Regel des Formats (1 oder 4). */
export function copyLimit(c: Pick<LegalityCard, "type_line" | "oracle_text">, base = 1): number {
  if (isBasicLand(c)) return Infinity;
  const t = text(c);
  if (/A deck can have any number of cards named/i.test(t)) return Infinity;
  const m = t.match(/A deck can have up to (\w+) cards named/i);
  if (m) {
    const words: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
    return words[m[1].toLowerCase()] ?? (Number(m[1]) || base);
  }
  return base;
}

const isLegendaryCreature = (c: LegalityCard) => /\bLegendary\b/.test(front(c.type_line)) && /\bCreature\b/.test(front(c.type_line));
const isBackground = (c: LegalityCard) => /\bLegendary\b/.test(front(c.type_line)) && /\bBackground\b/.test(front(c.type_line));
const canBeCommanderText = (c: LegalityCard) => /can be your commander/i.test(text(c));

/** Kann die Karte allein Commander sein? */
export function canBeCommander(c: LegalityCard, format: DeckFormatKey = "commander"): boolean {
  // Pauper Commander: jede Kreatur, auch nicht legendär (Seltenheit prüft der Kartenpool)
  if (format === "paupercommander" && /\bCreature\b/.test(front(c.type_line))) return true;
  if ((format === "brawl" || format === "standardbrawl") && /\bLegendary\b.*\bPlaneswalker\b/.test(front(c.type_line))) return true;
  return isLegendaryCreature(c) || canBeCommanderText(c);
}

// Partner-Varianten: "Partner", "Partner with X", "Partner—Survivors", "Friends forever",
// "Choose a Background" / Background, "Doctor's companion" / Time Lord Doctor
const hasPlainPartner = (c: LegalityCard) => /(^|\n)Partner(?! with)(?!—)( \(|\n|$)/.test(text(c));
const partnerWith = (c: LegalityCard) => text(c).match(/(^|\n)Partner with ([^(\n]+?)(?: \(|\n|$)/)?.[2]?.trim() ?? null;
const partnerGroup = (c: LegalityCard) => text(c).match(/(^|\n)Partner—([^(\n]+?)(?: \(|\n|$)/)?.[2]?.trim() ?? null;
const friendsForever = (c: LegalityCard) => /(^|\n)Friends forever/i.test(text(c));
const choosesBackground = (c: LegalityCard) => /(^|\n)Choose a Background/i.test(text(c));
const doctorsCompanion = (c: LegalityCard) => /(^|\n)Doctor's companion/i.test(text(c));
const isTimeLordDoctor = (c: LegalityCard) => /\bTime Lord Doctor\b/.test(front(c.type_line));

/** Dürfen diese zwei Karten zusammen Commander sein? */
export function validPair(a: LegalityCard, b: LegalityCard): boolean {
  if (hasPlainPartner(a) && hasPlainPartner(b)) return true;
  const pa = partnerWith(a), pb = partnerWith(b);
  if (pa && pb && pa === b.name && pb === a.name) return true;
  const ga = partnerGroup(a), gb = partnerGroup(b);
  if (ga && gb && ga === gb) return true;
  if (friendsForever(a) && friendsForever(b)) return true;
  if (choosesBackground(a) && isBackground(b)) return true;
  if (choosesBackground(b) && isBackground(a)) return true;
  if (doctorsCompanion(a) && isTimeLordDoctor(b) && !doctorsCompanion(b)) return true;
  if (doctorsCompanion(b) && isTimeLordDoctor(a) && !doctorsCompanion(a)) return true;
  return false;
}

function commanderCheck(commanders: LegalityCard[], format: DeckFormatKey): LegalityCheck {
  const base = { key: "commander" as const, label: "Commander" };
  if (commanders.length === 0) return { ...base, ok: false, detail: "Kein Commander festgelegt." };
  if (commanders.length > 2) {
    return { ...base, ok: false, detail: `${commanders.length} Commander – erlaubt sind einer oder zwei (Partner).`, cards: commanders.map((c) => c.name) };
  }
  if (commanders.length === 1) {
    const [c] = commanders;
    return canBeCommander(c, format)
      ? { ...base, ok: true, detail: `${c.name} darf Commander sein.` }
      : { ...base, ok: false, detail: `${c.name} ist keine ${format === "paupercommander" ? "Kreatur" : "legendäre Kreatur"} und darf nicht Commander sein.`, cards: [c.name] };
  }
  const [a, b] = commanders;
  if (!validPair(a, b)) {
    return { ...base, ok: false, detail: "Zwei Commander gehen nur mit Partner, „Partner with“, „Friends forever“, Background oder Doctor's companion.", cards: [a.name, b.name] };
  }
  // Background ist selbst keine Kreatur, darf aber als Partner dabei sein
  const bad = commanders.filter((c) => !canBeCommander(c, format) && !isBackground(c));
  return bad.length
    ? { ...base, ok: false, detail: `${bad.map((c) => c.name).join(", ")} darf nicht Commander sein.`, cards: bad.map((c) => c.name) }
    : { ...base, ok: true, detail: `${a.name} und ${b.name} dürfen zusammen Commander sein.` };
}

const uniqueNames = (cards: LegalityCard[]) => Array.from(new Set(cards.map((c) => c.name)));

/** 60-Karten-Formate: Mindestgröße, höchstens 4 Kopien (Deck + Sideboard zusammen), Sideboard bis 15, Kartenpool. */
function checkConstructed(cards: LegalityCard[], side: LegalityCard[], pool: CardPool | null, { size, label }: DeckFormat): LegalityResult {
  const all = [...cards, ...side];
  const counts = new Map<string, { n: number; card: LegalityCard }>();
  for (const card of all) counts.set(card.name, { n: (counts.get(card.name)?.n ?? 0) + 1, card });
  const list = Array.from(counts.values());
  const show = (l: typeof list) => l.map(({ n, card }) => `${n}× ${card.name}`);

  const checks: LegalityCheck[] = [
    cards.length >= size
      ? { key: "size", label: `Mindestens ${size} Karten`, ok: true, detail: `${cards.length} Karten im Deck.` }
      : { key: "size", label: `Mindestens ${size} Karten`, ok: false, detail: `${cards.length} Karten – es fehlen ${size - cards.length}.` },
  ];
  const tooMany = list.filter(({ n, card }) => n > copyLimit(card, 4));
  checks.push(
    tooMany.length
      ? { key: "singleton", label: "Höchstens 4 Kopien", ok: false, detail: "Deck und Sideboard zählen zusammen, Standardländer sind ausgenommen.", cards: show(tooMany) }
      : { key: "singleton", label: "Höchstens 4 Kopien", ok: true, detail: "Keine Karte mehr als viermal (Deck und Sideboard zusammen)." },
  );
  checks.push(
    side.length <= SIDEBOARD_MAX
      ? { key: "side", label: "Sideboard", ok: true, detail: `${side.length} von höchstens ${SIDEBOARD_MAX} Karten.` }
      : { key: "side", label: "Sideboard", ok: false, detail: `${side.length} Karten – ${side.length - SIDEBOARD_MAX} zu viel (höchstens ${SIDEBOARD_MAX}).` },
  );
  if (pool) {
    const withStatus = (status: string) => all.filter((c) => pool.get(c.name) === status);
    const banned = uniqueNames(withStatus("banned"));
    checks.push(
      banned.length
        ? { key: "banned", label: "Bannliste", ok: false, detail: `Diese Karten sind in ${label} verboten.`, cards: banned }
        : { key: "banned", label: "Bannliste", ok: true, detail: "Keine verbotene Karte im Deck." },
    );
    const outside = uniqueNames(withStatus("not_legal"));
    checks.push(
      outside.length
        ? { key: "pool", label: "Kartenpool", ok: false, detail: `Diese Karten gehören nicht zum Kartenpool von ${label}.`, cards: outside }
        : { key: "pool", label: "Kartenpool", ok: true, detail: `Alle Karten gehören zum Kartenpool von ${label}.` },
    );
    // Vintage: beschränkte Karten nur einmal
    const restricted = list.filter(({ n, card }) => n > 1 && pool.get(card.name) === "restricted");
    if (restricted.length) {
      checks.push({ key: "restricted", label: "Beschränkte Karten", ok: false, detail: `In ${label} ist davon nur eine Kopie erlaubt.`, cards: show(restricted) });
    }
  }
  return { legal: checks.every((c) => c.ok), checks };
}

export function checkDeckLegality(cards: LegalityCard[], pool: CardPool | null, format: DeckFormatKey = "commander", side: LegalityCard[] = []): LegalityResult {
  const rules = deckFormat(format);
  // Mit Commander ist das Side Deck nur eine Merkliste und zählt nicht
  if (!rules.commander) return checkConstructed(cards, side, pool, rules);
  const { size, label } = rules;
  const commanders = cards.filter((c) => c.is_commander);
  const checks: LegalityCheck[] = [];

  // 1) Deckgröße
  checks.push(
    cards.length === size
      ? { key: "size", label: `${size} Karten`, ok: true, detail: `Genau ${size} Karten inklusive Commander.` }
      : {
          key: "size",
          label: `${size} Karten`,
          ok: false,
          detail: cards.length < size ? `${cards.length} Karten – es fehlen ${size - cards.length}.` : `${cards.length} Karten – ${cards.length - size} zu viel.`,
        },
  );

  // 2) Commander
  checks.push(commanderCheck(commanders, format));

  // 3) Jede Karte nur einmal
  const counts = new Map<string, { n: number; card: LegalityCard }>();
  for (const c of cards) {
    const e = counts.get(c.name);
    counts.set(c.name, { n: (e?.n ?? 0) + 1, card: c });
  }
  const dupes = Array.from(counts.values()).filter(({ n, card }) => n > copyLimit(card));
  checks.push(
    dupes.length
      ? { key: "singleton", label: "Jede Karte einmal", ok: false, detail: "Außer Standardländern darf jede Karte nur einmal im Deck sein.", cards: dupes.map(({ n, card }) => `${n}× ${card.name}`) }
      : { key: "singleton", label: "Jede Karte einmal", ok: true, detail: "Keine doppelten Karten (Standardländer ausgenommen)." },
  );

  // 4) Farbidentität
  const identity = unionIdentity(commanders.map((c) => c.color_identity ?? c.colors ?? []));
  let outside = commanders.length
    ? cards.filter((c) => !c.is_commander && !withinIdentity(c.color_identity ?? c.colors ?? [], identity))
    : [];
  // Brawl: Ein farbloser Commander darf Standardländer eines beliebigen Typs spielen
  if ((format === "brawl" || format === "standardbrawl") && !identity.length) {
    const basics = new Set(outside.filter(isBasicLand).map((c) => c.name));
    if (basics.size === 1) outside = outside.filter((c) => !isBasicLand(c));
  }
  checks.push(
    outside.length
      ? { key: "identity", label: "Farbidentität", ok: false, detail: "Diese Karten haben Farben (auch in Manasymbolen im Text), die der Commander nicht hat.", cards: Array.from(new Set(outside.map((c) => c.name))) }
      : { key: "identity", label: "Farbidentität", ok: true, detail: commanders.length ? "Alle Karten passen zur Farbidentität des Commanders." : "Ohne Commander nicht prüfbar." },
  );

  // 5) Kartenpool und Bannliste
  if (pool) {
    const names = (match: (status: string | undefined, c: LegalityCard) => boolean) =>
      Array.from(new Set(cards.filter((c) => match(pool.get(c.name), c)).map((c) => c.name)));
    // "restricted" gibt es bei Duel Commander: im Deck erlaubt, als Commander verboten
    const banned = names((s, c) => s === "banned" || (s === "restricted" && c.is_commander));
    checks.push(
      banned.length
        ? { key: "banned", label: "Bannliste", ok: false, detail: `Diese Karten sind in ${label} verboten.`, cards: banned }
        : { key: "banned", label: "Bannliste", ok: true, detail: "Keine verbotene Karte im Deck." },
    );
    // Commander kennt nur die Bannliste (Vorschau-Karten wären sonst „nicht erlaubt“)
    if (format !== "commander") {
      const outsidePool = names((s) => s === "not_legal");
      checks.push(
        outsidePool.length
          ? { key: "pool", label: "Kartenpool", ok: false, detail: `Diese Karten gehören nicht zum Kartenpool von ${label}.`, cards: outsidePool }
          : { key: "pool", label: "Kartenpool", ok: true, detail: `Alle Karten gehören zum Kartenpool von ${label}.` },
      );
    }
  }

  // ohne Commander ist die Identität nicht prüfbar, aber das Deck trotzdem nicht legal
  return { legal: checks.every((c) => c.ok), checks };
}
