import type { CardRole } from "@/lib/cardRoles";
import { isLand } from "@/lib/cardRoles";
import { withinIdentity } from "@/lib/colorIdentity";

export type DeckCardLike = {
  name: string;
  type_line: string | null;
  oracle_text: string | null;
  cmc: number | null;
  colors: string[] | null;
  color_identity?: string[] | null;
  is_commander: boolean;
};

// Rollen je Kartenname aus Scryfall-Tags (lib/cardRoles.ts). Fehlt eine
// Karte darin, greifen die Oracle-Text-Muster unten als Rückfall.
export type RolesByName = Map<string, CardRole[]>;

export type DeckSuggestion = {
  severity: "info" | "warning";
  message: string;
};

const RAMP_PATTERNS = [
  /search your library for a basic land/i,
  /add \{[wubrgc]\}/i,
  /add one mana/i,
  /mana of any (one )?color/i,
];

const REMOVAL_PATTERNS = [
  /destroy target/i,
  /exile target/i,
  /target (creature|permanent|player) (gets|loses)/i,
  /deals? \d+ damage to target/i,
];

const DRAW_PATTERNS = [
  /draw a card/i,
  /draw two cards/i,
  /draw cards/i,
];

const WIPE_PATTERNS = [
  /destroy all/i,
  /each (creature|player) sacrifices/i,
  /exile all/i,
];

function matchesAny(text: string | null, patterns: RegExp[]): boolean {
  if (!text) return false;
  return patterns.some((p) => p.test(text));
}

const FALLBACK_PATTERNS: Partial<Record<CardRole, RegExp[]>> = {
  ramp: RAMP_PATTERNS,
  removal: REMOVAL_PATTERNS,
  draw: DRAW_PATTERNS,
  wipe: WIPE_PATTERNS,
};

// Hat die Karte die Rolle? Scryfall-Tags, sonst Oracle-Text-Muster.
export function hasRole(card: DeckCardLike, role: CardRole, roles?: RolesByName): boolean {
  const known = roles?.get(card.name);
  if (known) return known.includes(role);
  const patterns = FALLBACK_PATTERNS[role];
  return patterns ? matchesAny(card.oracle_text, patterns) : false;
}

// Richtwerte je Deckgröße (100 = Commander, 60 = Standard Brawl)
const guide = (deckSize: number) =>
  deckSize === 60
    ? { lands: 22, landsText: "23–26", roles: 5, rolesText: "5–7", rampText: "5–7" }
    : { lands: 34, landsText: "35–38", roles: 8, rolesText: "8–10", rampText: "8–12" };

export function analyzeDeck(
  cards: DeckCardLike[],
  commanderColorIdentity: string[],
  roles?: RolesByName,
  deckSize = 100,
  /** false = 60-Karten-Format ohne Commander: keine Richtwerte für Ramp, Removal, Draw, Wipes */
  hasCommander = true
): { stats: Record<string, number>; suggestions: DeckSuggestion[] } {
  const t = guide(deckSize);
  const nonCommander = cards.filter((c) => !c.is_commander);

  const lands = nonCommander.filter((c) => isLand(c));
  const nonlands = nonCommander.filter((c) => !isLand(c));

  const ramp = nonlands.filter((c) => hasRole(c, "ramp", roles));
  const removal = nonlands.filter((c) => hasRole(c, "removal", roles));
  const draw = nonlands.filter((c) => hasRole(c, "draw", roles));
  const wipes = nonlands.filter((c) => hasRole(c, "wipe", roles));

  const avgCmc =
    nonlands.reduce((sum, c) => sum + (c.cmc ?? 0), 0) /
    (nonlands.length || 1);

  const highCurve = nonlands.filter((c) => (c.cmc ?? 0) >= 6);

  // Farbidentität-Verstöße: Identität der Karte (inkl. Fähigkeitskosten)
  // außerhalb der Commander-Identität. Ohne Identität: Rückfall auf Farben.
  const illegalColors = commanderColorIdentity.length
    ? nonCommander.filter(
        (c) => !withinIdentity(c.color_identity ?? c.colors ?? [], commanderColorIdentity)
      )
    : [];

  const totalCards = cards.length;

  const suggestions: DeckSuggestion[] = [];

  if (totalCards > 0 && totalCards < deckSize) {
    suggestions.push({
      severity: "warning",
      message: `Das Deck hat aktuell ${totalCards} Karten – für ein vollständiges Deck fehlen ${
        deckSize - totalCards
      } Karten bis zur Deckgröße von ${deckSize}.`,
    });
  }

  if (!hasCommander && totalCards >= deckSize && lands.length < 18) {
    suggestions.push({
      severity: "info",
      message: `${lands.length} Länder sind wenig. Üblich sind 20–26 auf 60 Karten, sehr schnelle Decks kommen mit weniger aus.`,
    });
  }

  if (hasCommander && lands.length < t.lands && totalCards >= deckSize * 0.6) {
    suggestions.push({
      severity: "warning",
      message: `Nur ${lands.length} Länder erkannt. Empfohlen sind meist ${t.landsText} für ein konsistentes Deck.`,
    });
  }

  if (hasCommander && ramp.length < t.roles && totalCards >= deckSize * 0.6) {
    suggestions.push({
      severity: "warning",
      message: `Nur ${ramp.length} Mana-Beschleuniger gefunden. ${t.rampText} Ramp-Karten sorgen für konstantere Starts.`,
    });
  }

  if (hasCommander && removal.length < t.roles && totalCards >= deckSize * 0.6) {
    suggestions.push({
      severity: "warning",
      message: `Nur ${removal.length} Removal-/Interaktionskarten gefunden. ${t.rolesText} werden empfohlen, um auf Bedrohungen reagieren zu können.`,
    });
  }

  if (hasCommander && draw.length < t.roles && totalCards >= deckSize * 0.6) {
    suggestions.push({
      severity: "warning",
      message: `Nur ${draw.length} Kartenzieh-Effekte gefunden. ${t.rolesText} helfen, nicht die Hand leer zu spielen.`,
    });
  }

  if (hasCommander && wipes.length === 0 && totalCards >= deckSize * 0.6) {
    suggestions.push({
      severity: "info",
      message:
        "Kein Board Wipe (z. B. Massenvernichtung) erkannt. Optional, aber in mehrspielerigen Partien oft hilfreich.",
    });
  }

  if (highCurve.length > nonlands.length * 0.25 && nonlands.length > 0) {
    suggestions.push({
      severity: "info",
      message: `${highCurve.length} Karten kosten 6+ Mana – das ist recht oberlastig. Eine niedrigere Kurve sorgt für mehr Konsistenz.`,
    });
  }

  if (illegalColors.length > 0) {
    suggestions.push({
      severity: "warning",
      message: `${illegalColors.length} Karte(n) liegen außerhalb der Farbidentität des Commanders und sind regeltechnisch nicht erlaubt: ${illegalColors
        .map((c) => c.name)
        .join(", ")}`,
    });
  }

  if (suggestions.length === 0 && totalCards >= deckSize * 0.6) {
    suggestions.push({
      severity: "info",
      message: hasCommander
        ? "Die Grundstruktur (Länder, Ramp, Removal, Draw) sieht solide aus!"
        : "Länderzahl und Manakurve sehen solide aus!",
    });
  }

  return {
    stats: {
      totalCards,
      lands: lands.length,
      ramp: ramp.length,
      removal: removal.length,
      draw: draw.length,
      wipes: wipes.length,
      avgCmc: Math.round(avgCmc * 100) / 100,
    },
    suggestions,
  };
}

// Leitet aus dem Deck ab, in welchen Kategorien Vorschläge sinnvoll sind
// (unterhalb der Richtwerte). Reihenfolge = Priorität.
export function weakCategories(
  cards: DeckCardLike[],
  roles?: RolesByName,
  deckSize = 100
): Array<"ramp" | "removal" | "draw" | "wipe"> {
  const { stats } = analyzeDeck(cards, [], roles, deckSize);
  const weak: Array<"ramp" | "removal" | "draw" | "wipe"> = [];
  if (stats.removal < guide(deckSize).roles) weak.push("removal");
  if (stats.ramp < guide(deckSize).roles) weak.push("ramp");
  if (stats.draw < guide(deckSize).roles) weak.push("draw");
  if (stats.wipes < 1) weak.push("wipe");
  return weak;
}
