// Commander-Legalität eines Decks (rein, getestet). Geprüft werden die
// offiziellen Deckbau-Regeln: genau 100 Karten inkl. Commander, gültige(r)
// Commander (auch Partner-Paare und Background), jede Karte nur einmal
// (außer Standardländern und Karten mit eigener Ausnahme), Farbidentität
// und die Bannliste.

import { unionIdentity, withinIdentity } from "@/lib/colorIdentity";

export type LegalityCard = {
  name: string;
  type_line: string | null;
  oracle_text: string | null;
  colors: string[] | null;
  color_identity?: string[] | null;
  is_commander: boolean;
};

export type LegalityCheck = {
  key: "size" | "commander" | "singleton" | "identity" | "banned";
  label: string;
  ok: boolean;
  /** kurze Erklärung, was nicht passt (oder dass es passt) */
  detail: string;
  /** betroffene Karten */
  cards?: string[];
};

export type LegalityResult = { legal: boolean; checks: LegalityCheck[] };

const front = (s: string | null | undefined) => (s ?? "").split(" // ")[0];
const text = (c: LegalityCard) => c.oracle_text ?? "";

export function isBasicLand(c: LegalityCard): boolean {
  return /\bBasic\b/.test(front(c.type_line)) && /\bLand\b/.test(front(c.type_line));
}

/** Höchstzahl gleichnamiger Karten (Infinity = beliebig viele). */
export function copyLimit(c: LegalityCard): number {
  if (isBasicLand(c)) return Infinity;
  const t = text(c);
  if (/A deck can have any number of cards named/i.test(t)) return Infinity;
  const m = t.match(/A deck can have up to (\w+) cards named/i);
  if (m) {
    const words: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
    return words[m[1].toLowerCase()] ?? (Number(m[1]) || 1);
  }
  return 1;
}

const isLegendaryCreature = (c: LegalityCard) => /\bLegendary\b/.test(front(c.type_line)) && /\bCreature\b/.test(front(c.type_line));
const isBackground = (c: LegalityCard) => /\bLegendary\b/.test(front(c.type_line)) && /\bBackground\b/.test(front(c.type_line));
const canBeCommanderText = (c: LegalityCard) => /can be your commander/i.test(text(c));

/** Kann die Karte allein Commander sein? */
export function canBeCommander(c: LegalityCard): boolean {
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

function commanderCheck(commanders: LegalityCard[]): LegalityCheck {
  const base = { key: "commander" as const, label: "Commander" };
  if (commanders.length === 0) return { ...base, ok: false, detail: "Kein Commander festgelegt." };
  if (commanders.length > 2) {
    return { ...base, ok: false, detail: `${commanders.length} Commander – erlaubt sind einer oder zwei (Partner).`, cards: commanders.map((c) => c.name) };
  }
  if (commanders.length === 1) {
    const [c] = commanders;
    return canBeCommander(c)
      ? { ...base, ok: true, detail: `${c.name} darf Commander sein.` }
      : { ...base, ok: false, detail: `${c.name} ist keine legendäre Kreatur und darf nicht Commander sein.`, cards: [c.name] };
  }
  const [a, b] = commanders;
  if (!validPair(a, b)) {
    return { ...base, ok: false, detail: "Zwei Commander gehen nur mit Partner, „Partner with“, „Friends forever“, Background oder Doctor's companion.", cards: [a.name, b.name] };
  }
  // Background ist selbst keine Kreatur, darf aber als Partner dabei sein
  const bad = commanders.filter((c) => !canBeCommander(c) && !isBackground(c));
  return bad.length
    ? { ...base, ok: false, detail: `${bad.map((c) => c.name).join(", ")} darf nicht Commander sein.`, cards: bad.map((c) => c.name) }
    : { ...base, ok: true, detail: `${a.name} und ${b.name} dürfen zusammen Commander sein.` };
}

export function checkCommanderLegality(cards: LegalityCard[], banned: Set<string> | null): LegalityResult {
  const commanders = cards.filter((c) => c.is_commander);
  const checks: LegalityCheck[] = [];

  // 1) Deckgröße
  checks.push(
    cards.length === 100
      ? { key: "size", label: "100 Karten", ok: true, detail: "Genau 100 Karten inklusive Commander." }
      : {
          key: "size",
          label: "100 Karten",
          ok: false,
          detail: cards.length < 100 ? `${cards.length} Karten – es fehlen ${100 - cards.length}.` : `${cards.length} Karten – ${cards.length - 100} zu viel.`,
        },
  );

  // 2) Commander
  checks.push(commanderCheck(commanders));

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
  const outside = commanders.length
    ? cards.filter((c) => !c.is_commander && !withinIdentity(c.color_identity ?? c.colors ?? [], identity))
    : [];
  checks.push(
    outside.length
      ? { key: "identity", label: "Farbidentität", ok: false, detail: "Diese Karten haben Farben (auch in Manasymbolen im Text), die der Commander nicht hat.", cards: Array.from(new Set(outside.map((c) => c.name))) }
      : { key: "identity", label: "Farbidentität", ok: true, detail: commanders.length ? "Alle Karten passen zur Farbidentität des Commanders." : "Ohne Commander nicht prüfbar." },
  );

  // 5) Bannliste
  if (banned) {
    const hits = Array.from(new Set(cards.filter((c) => banned.has(c.name)).map((c) => c.name)));
    checks.push(
      hits.length
        ? { key: "banned", label: "Bannliste", ok: false, detail: "Diese Karten sind in Commander verboten.", cards: hits }
        : { key: "banned", label: "Bannliste", ok: true, detail: "Keine verbotene Karte im Deck." },
    );
  }

  // ohne Commander ist die Identität nicht prüfbar, aber das Deck trotzdem nicht legal
  return { legal: checks.every((c) => c.ok), checks };
}
