// Commander-Bracket-Einstufung nach dem offiziellen 5-Stufen-System (Beta),
// Stand 14. Dezember 2026:
// https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026
//
//   1 Exhibition / 2 Battlecruiser: keine Game Changer, keine Zwei-Karten-Combos,
//     höchstens ein Extrazug, keine Massen-Landzerstörung
//   3 Clash: wie 2, aber bis zu 3 Game Changer (kein dauerhaftes schnelles Mana)
//   4 High-Power: bis zu 6 Game Changer, davon höchstens 3 schnelles Mana;
//     Combos und Extrazüge erlaubt, keine Massen-Landzerstörung
//   5 Unlimited: keine Einschränkungen (enthält cEDH)
//
// Rein funktional und testbar. Die Game-Changer-Liste kommt von Scryfall
// (is:gamechanger) und wird übergeben, damit sie aktuell bleibt.

import { detectCombos, formatCombo } from "@/lib/combos";

export type BracketCardLike = {
  name: string;
  type_line: string | null;
  oracle_text: string | null;
  is_commander: boolean;
};

export type Bracket = 1 | 2 | 3 | 4 | 5;

export type BracketResult = {
  bracket: Bracket;
  label: string;
  gameChangers: string[];
  reasons: string[];
  signals: {
    gameChangerCount: number;
    /** Game Changer der Kategorie „Permanent Fast Mana“ */
    fastManaGameChangers: string[];
    massLandDenial: string[];
    fastMana: string[];
    tutors: string[];
    extraTurns: string[];
    twoCardCombo: boolean;
  };
};

// Zusätzliche, verlässlichere Daten von Commander Spellbook
// (siehe bracketExtras in lib/commanderSpellbook.ts).
export type BracketExtras = {
  gameChangers?: string[];
  fastManaGameChangers?: string[];
  massLandDenial?: string[];
  extraTurns?: string[];
  /** Karten, bei denen mehrere Extrazüge unwahrscheinlich sind (z. B. Ral Zarek) – zählen nicht */
  unlikelyExtraTurns?: string[];
  twoCardCombos?: string[][];
  /** Zwei-Karten-Combos, die noch etwas voraussetzen: nur Hinweis */
  contextualCombos?: string[][];
  /** Combos mit unendlich vielen Extrazügen */
  extraTurnCombos?: string[][];
};

export const BRACKET_LABEL: Record<Bracket, string> = {
  1: "Bracket 1 – Exhibition (Themendecks)",
  2: "Bracket 2 – Battlecruiser (gemütlich)",
  3: "Bracket 3 – Clash (getunt)",
  4: "Bracket 4 – High-Power",
  5: "Bracket 5 – Unlimited (inkl. cEDH)",
};

// Offizielle Kategorie „Permanent Fast Mana“ der Game-Changer-Liste
// (14.12.2026). Scryfall kennt die Kategorien nicht, darum hier gepflegt;
// Commander Spellbook ergänzt spätere Neuzugänge.
export const FAST_MANA_GAME_CHANGERS = [
  "Ancient Tomb",
  "Chrome Mox",
  "Gaea's Cradle",
  "Gemstone Caverns",
  "Grim Monolith",
  "Lion's Eye Diamond",
  "Mana Vault",
  "Mishra's Workshop",
  "Mox Amber",
  "Mox Diamond",
  "Mox Opal",
  "Serra's Sanctum",
];

const MASS_LAND_DENIAL = [
  /destroy all (?:(?!except)[^.])*\blands\b/i,
  /each player sacrifices (?:all|two|three|four|five|six|seven|x)\b[^.]*\blands\b/i,
];

const EXTRA_TURN = /\btakes? (?:an|two|three|that many|x) extra turns?\b/i;
// Eine einzelne Karte, die gleich mehrere Extrazüge gibt (z. B. Time Stretch)
const MULTI_EXTRA_TURN = /\btakes? (?:two|three|that many|x) extra turns\b/i;

// Grobe Heuristik für schnelle Manabeschleunigung (nur Hinweis)
const FAST_MANA = [
  /add .*mana.*(?:that|which) .*doesn't empty/i,
  /add \{c\}\{c\}/i,
  /search your library for a .*land card.*onto the battlefield/i,
];

// Tutoren (nur Hinweis)
const TUTOR = [
  /search your library for a(?:n)? .*card.*(?:hand|onto the battlefield|top)/i,
];

function matchesAny(text: string | null, patterns: RegExp[]): boolean {
  if (!text) return false;
  return patterns.some((p) => p.test(text));
}

// Vorderseite in Kleinbuchstaben: „Tergrid, God of Fright // …“ und
// „Tergrid, God of Fright“ sind dieselbe Karte.
export function bracketKey(name: string): string {
  return name.split(" // ")[0].trim().toLowerCase();
}

function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, string>();
  for (const n of names) if (!seen.has(bracketKey(n))) seen.set(bracketKey(n), n);
  return Array.from(seen.values());
}

export function analyzeBracket(
  cards: BracketCardLike[],
  gameChangerNames: string[],
  extras: BracketExtras = {}
): BracketResult {
  const gcSet = new Set([...gameChangerNames, ...(extras.gameChangers ?? [])].map(bracketKey));
  const fastSet = new Set([...FAST_MANA_GAME_CHANGERS, ...(extras.fastManaGameChangers ?? [])].map(bracketKey));

  const gameChangers = uniqueNames(cards.filter((c) => gcSet.has(bracketKey(c.name))).map((c) => c.name));
  const fastManaGameChangers = gameChangers.filter((n) => fastSet.has(bracketKey(n)));

  // Die Textsuche ist nur Ersatz, wenn Spellbook ausfällt: Sie träfe z. B. auch
  // Ajani Vengeant (letzte Fähigkeit) oder Emrakul (Extrazug für den Gegner).
  const massLandDenial = uniqueNames(
    extras.massLandDenial ?? cards.filter((c) => matchesAny(c.oracle_text, MASS_LAND_DENIAL)).map((c) => c.name)
  );

  const unlikely = new Set((extras.unlikelyExtraTurns ?? []).map(bracketKey));
  const extraTurnCards = cards.filter((c) => !unlikely.has(bracketKey(c.name)) && matchesAny(c.oracle_text, [EXTRA_TURN]));
  // Spellbook meldet Extrazug-Karten erst ab zwei – eine einzelne findet der Text.
  const turnsFromText = uniqueNames(extraTurnCards.map((c) => c.name));
  const extraTurns =
    extras.extraTurns === undefined || (extras.extraTurns.length === 0 && turnsFromText.length === 1)
      ? turnsFromText
      : uniqueNames(extras.extraTurns);
  const multiTurn = extraTurnCards.filter((c) => matchesAny(c.oracle_text, [MULTI_EXTRA_TURN])).map((c) => c.name);

  const fastMana = cards.filter((c) => matchesAny(c.oracle_text, FAST_MANA)).map((c) => c.name);
  const tutors = cards
    .filter((c) => matchesAny(c.oracle_text, TUTOR) && !c.type_line?.toLowerCase().includes("land"))
    .map((c) => c.name);

  // Kuratierte Liste (lib/combos.ts) plus Commander Spellbook. Der Schlüssel
  // ist unabhängig von der Reihenfolge der Karten.
  const comboKey = (names: string[]) => names.map(bracketKey).sort().join("|");
  const comboTexts = new Map<string, string>();
  for (const p of detectCombos(cards.map((c) => c.name))) comboTexts.set(comboKey([p.a, p.b]), formatCombo(p));
  for (const names of extras.twoCardCombos ?? []) {
    if (!comboTexts.has(comboKey(names))) comboTexts.set(comboKey(names), names.join(" + "));
  }
  const combos = Array.from(comboTexts.values());
  const contextual = (extras.contextualCombos ?? []).filter((names) => !comboTexts.has(comboKey(names)));

  const gcCount = gameChangers.length;
  const fastCount = fastManaGameChangers.length;
  const reasons: string[] = [];
  let bracket: Bracket = 2;
  const atLeast = (b: Bracket, reason: string) => {
    if (b > bracket) bracket = b;
    reasons.push(reason);
  };

  if (massLandDenial.length > 0) {
    atLeast(5, `Massen-Landzerstörung (${massLandDenial.join(", ")}) ist nur in Bracket 5 vorgesehen.`);
  }

  if (gcCount > 6) atLeast(5, `${gcCount} Game Changer (mehr als 6) → Bracket 5.`);
  else if (gcCount > 3) atLeast(4, `${gcCount} Game Changer (4–6) → mindestens Bracket 4.`);
  else if (gcCount > 0) atLeast(3, `${gcCount} Game Changer (1–3) → mindestens Bracket 3.`);
  else reasons.push("Keine Game Changer.");

  if (fastCount > 3) {
    atLeast(5, `${fastCount} Game Changer mit schnellem Mana (mehr als 3) → Bracket 5: ${fastManaGameChangers.join(", ")}.`);
  } else if (fastCount > 0) {
    atLeast(4, `Schnelles Mana von der Game-Changer-Liste (${fastManaGameChangers.join(", ")}) → mindestens Bracket 4.`);
  }

  if (combos.length > 0) {
    atLeast(4, `Zwei-Karten-Combo(s) → mindestens Bracket 4: ${combos.join("; ")}.`);
  }
  if (contextual.length > 0) {
    reasons.push(
      `Mögliche Zwei-Karten-Combo(s) mit weiteren Voraussetzungen: ${contextual.map((c) => c.join(" + ")).join("; ")}. Sind sie geplant, gehört das Deck in Bracket 4.`
    );
  }

  const turnCombos = extras.extraTurnCombos ?? [];
  if (turnCombos.length > 0) {
    atLeast(4, `Combo mit unendlich vielen Extrazügen → mindestens Bracket 4: ${turnCombos.map((c) => c.join(" + ")).join("; ")}.`);
  }
  if (extraTurns.length >= 2) {
    atLeast(4, `${extraTurns.length} Extrazug-Karten (${extraTurns.join(", ")}) → mindestens Bracket 4.`);
  } else if (multiTurn.length > 0) {
    atLeast(4, `${multiTurn[0]} gibt mehrere Extrazüge → mindestens Bracket 4.`);
  } else if (extraTurns.length === 1) {
    reasons.push(
      `Eine Extrazug-Karte (${extraTurns[0]}) ist überall in Ordnung – außer du willst sie mehrfach nutzen, dann Bracket 4.`
    );
  }

  // Verschiebt die Stufe nicht, hilft aber beim eigenen Einordnen.
  if (bracket < 4 && (fastMana.length >= 2 || tutors.length >= 3)) {
    reasons.push(
      `Viele Tempo-Signale (schnelle Manabeschleunigung: ${fastMana.length}, Tutoren: ${tutors.length}) – ggf. eine Stufe höher einordnen.`
    );
  }

  return {
    bracket,
    label: BRACKET_LABEL[bracket],
    gameChangers,
    reasons,
    signals: {
      gameChangerCount: gcCount,
      fastManaGameChangers,
      massLandDenial,
      fastMana,
      tutors,
      extraTurns,
      twoCardCombo: combos.length > 0,
    },
  };
}
