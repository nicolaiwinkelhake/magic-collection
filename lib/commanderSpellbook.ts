// Commander Spellbook – kostenlose, kuratierte Combo-Datenbank (kein API-Key nötig).
// https://backend.commanderspellbook.com/find-my-combos
// Liefert echte, verifizierte Combos statt Karten-Texte von der KI "erraten" zu lassen.

import type { BracketExtras } from "@/lib/bracket";

const API_URL = "https://backend.commanderspellbook.com/find-my-combos";
const MAX_MAIN_CARDS = 600;
const FETCH_TIMEOUT_MS = 12000;
// find-my-combos mit vielen Karten antwortet mit bis zu ~4 MB – mehr Zeit und ein zweiter Versuch
const FIND_TIMEOUT_MS = 22000;
const FIND_ATTEMPTS = 2;

export type Combo = {
  /** Variante bei Commander Spellbook (für die Detailseite) */
  id?: string;
  cards: string[];
  produces: string[];
  description: string;
  popularity: number;
  /** Farbidentität der Combo (WUBRG); fehlt bei älteren gespeicherten Ergebnissen */
  identity?: string[];
};

export type AlmostCombo = Combo & {
  missing: string[];
};

export type ComboSearchResult = {
  included: Combo[];
  almostIncluded: AlmostCombo[];
};

type SpellbookVariant = {
  id?: string;
  uses?: { card: { name: string } }[];
  produces?: { feature: { name: string } }[];
  description?: string;
  popularity?: number | null;
  identity?: string;
};

function toCombo(variant: SpellbookVariant): Combo {
  return {
    id: variant.id,
    cards: (variant.uses ?? []).map((u) => u.card.name),
    produces: (variant.produces ?? []).map((p) => p.feature.name),
    description: variant.description ?? "",
    popularity: variant.popularity ?? 0,
    identity: (variant.identity ?? "").split("").filter((c) => "WUBRG".includes(c)),
  };
}

export async function findCombos(
  mainCardNames: string[],
  commanderNames: string[]
): Promise<ComboSearchResult | null> {
  const main = Array.from(new Set(mainCardNames)).slice(0, MAX_MAIN_CARDS);
  if (main.length === 0) return null;

  const body = JSON.stringify({
    main: main.map((card) => ({ card, quantity: 1 })),
    commanders: commanderNames.map((card) => ({ card, quantity: 1 })),
  });
  let results: { included?: SpellbookVariant[]; almostIncluded?: SpellbookVariant[] } | null = null;
  for (let attempt = 1; attempt <= FIND_ATTEMPTS && !results; attempt++) {
    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "MagicCollectionApp/1.0" },
        body,
        // Externe API kann langsam/nicht erreichbar sein - darf die ganze Route nicht blockieren.
        signal: AbortSignal.timeout(FIND_TIMEOUT_MS),
      });
      if (!res.ok) {
        console.warn("Commander Spellbook: HTTP", res.status, `(Versuch ${attempt}, ${main.length} Karten)`);
        if (res.status < 500 && res.status !== 429) break; // Anfrage selbst fehlerhaft
      } else {
        results = (await res.json())?.results ?? null;
      }
    } catch (e) {
      console.warn("Commander Spellbook:", e instanceof Error ? e.name + " " + e.message : e, `(Versuch ${attempt}, ${main.length} Karten)`);
    }
    if (!results && attempt < FIND_ATTEMPTS) await new Promise((r) => setTimeout(r, 1500));
  }
  if (!results) return null;
  try {
    const owned = new Set([...main, ...commanderNames].map((n) => n.toLowerCase()));

    const included: Combo[] = (results.included ?? [])
      .map(toCombo)
      .sort((a: Combo, b: Combo) => b.popularity - a.popularity);

    const almostIncluded: AlmostCombo[] = (results.almostIncluded ?? [])
      .map((variant: SpellbookVariant) => {
        const combo = toCombo(variant);
        const missing = combo.cards.filter((c) => !owned.has(c.toLowerCase()));
        return { ...combo, missing };
      })
      .filter((c: AlmostCombo) => c.missing.length > 0 && c.missing.length <= 2)
      .sort((a: AlmostCombo, b: AlmostCombo) => b.popularity - a.popularity);

    return { included, almostIncluded };
  } catch {
    return null;
  }
}

// Combos, an denen eine bestimmte Karte (z. B. der Commander) beteiligt ist,
// nach Beliebtheit. Link: https://commanderspellbook.com/combo/<id>/
export type CardCombo = Combo & { id: string; bracketTag: string | null };

export async function findCombosWithCard(cardName: string, limit = 12): Promise<CardCombo[]> {
  const params = new URLSearchParams({
    q: `card:"${cardName.replace(/"/g, "")}"`,
    ordering: "-popularity",
    limit: String(limit),
  });
  try {
    const res = await fetch(`https://backend.commanderspellbook.com/variants/?${params}`, {
      headers: { "User-Agent": "MagicCollectionApp/1.0" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return ((data?.results ?? []) as Array<SpellbookVariant & { id: string; bracketTag?: string | null }>).map((v) => ({
      ...toCombo(v),
      id: v.id,
      bracketTag: v.bracketTag ?? null,
    }));
  } catch {
    return [];
  }
}

// Eine Combo-Variante mit allem, was die Detailseite braucht.
export type ComboDetail = {
  id: string;
  cards: Array<{ name: string; typeLine: string; image: string | null; zones: string[]; mustBeCommander: boolean }>;
  produces: string[];
  /** Schritte (Englisch, je Zeile ein Schritt) */
  steps: string[];
  easyPrerequisites: string;
  notablePrerequisites: string;
  manaNeeded: string;
  /** Farbidentität, z. B. ["B","G"] (farblos = []) */
  identity: string[];
  popularity: number;
  bracketTag: string | null;
};

type SpellbookVariantFull = {
  id: string;
  uses?: Array<{
    card: { name: string; typeLine?: string; imageUriFrontNormal?: string | null };
    zoneLocations?: string[];
    mustBeCommander?: boolean;
  }>;
  produces?: { feature: { name: string } }[];
  description?: string;
  easyPrerequisites?: string;
  notablePrerequisites?: string;
  manaNeeded?: string;
  identity?: string;
  popularity?: number | null;
  bracketTag?: string | null;
};

export function toComboDetail(v: SpellbookVariantFull): ComboDetail {
  return {
    id: v.id,
    cards: (v.uses ?? []).map((u) => ({
      name: u.card.name,
      typeLine: u.card.typeLine ?? "",
      image: u.card.imageUriFrontNormal ?? null,
      zones: u.zoneLocations ?? [],
      mustBeCommander: !!u.mustBeCommander,
    })),
    produces: (v.produces ?? []).map((p) => p.feature.name),
    steps: (v.description ?? "").split("\n").map((s) => s.trim()).filter(Boolean),
    easyPrerequisites: v.easyPrerequisites ?? "",
    notablePrerequisites: v.notablePrerequisites ?? "",
    manaNeeded: v.manaNeeded ?? "",
    identity: (v.identity ?? "").split("").filter((c) => "WUBRG".includes(c)),
    popularity: v.popularity ?? 0,
    bracketTag: v.bracketTag ?? null,
  };
}

export async function getComboVariant(id: string): Promise<ComboDetail | null> {
  if (!/^[\w-]{1,80}$/.test(id)) return null;
  try {
    const res = await fetch(`https://backend.commanderspellbook.com/variants/${encodeURIComponent(id)}/`, {
      headers: { "User-Agent": "MagicCollectionApp/1.0" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return toComboDetail((await res.json()) as SpellbookVariantFull);
  } catch {
    return null;
  }
}

// Regeln aus /estimate-bracket. Seit Dezember 2026 liefert Spellbook Gründe je
// Regel (Karten oder Combo-Varianten) statt Merkmalen je Karte.
export type BracketFlags = Array<{ rule: string; cards: string[]; variants: string[] }>;

export function toBracketFlags(data: unknown): BracketFlags | null {
  const reasons = (data as { reasons?: unknown } | null)?.reasons;
  // Unbekanntes Format wie einen Ausfall behandeln, nicht wie „nichts gefunden“
  if (!Array.isArray(reasons)) return null;
  return reasons.map((r) => ({ rule: String(r?.rule ?? ""), cards: r?.cards ?? [], variants: r?.variants ?? [] }));
}

export async function estimateBracketFlags(
  mainCardNames: string[],
  commanderNames: string[]
): Promise<BracketFlags | null> {
  const main = Array.from(new Set(mainCardNames)).slice(0, MAX_MAIN_CARDS);
  try {
    const res = await fetch("https://backend.commanderspellbook.com/estimate-bracket", {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "MagicCollectionApp/1.0" },
      body: JSON.stringify({
        main: main.map((card) => ({ card, quantity: 1 })),
        commanders: commanderNames.map((card) => ({ card, quantity: 1 })),
      }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn("Commander Spellbook (Bracket): HTTP", res.status);
      return null;
    }
    const flags = toBracketFlags(await res.json());
    if (!flags) console.warn("Commander Spellbook (Bracket): unbekanntes Antwortformat");
    return flags;
  } catch {
    return null;
  }
}

// Spellbook-Antworten für analyzeBracket aufbereiten. Ohne Bracket-Regeln
// (Ausfall) werden gefundene Zwei-Karten-Combos nur als Hinweis gezeigt.
export function bracketExtras(flags: BracketFlags | null, combos: ComboSearchResult | null): BracketExtras {
  const included = combos?.included ?? [];
  if (!flags) return { contextualCombos: included.filter((c) => c.cards.length === 2).map((c) => c.cards) };
  const byId = new Map(included.map((c) => [c.id, c.cards]));
  const cards = (...rules: string[]) => flags.filter((f) => rules.includes(f.rule)).flatMap((f) => f.cards);
  const variants = (rule: string) =>
    flags
      .filter((f) => f.rule === rule)
      .flatMap((f) => f.variants)
      .map((id) => byId.get(id) ?? [`Combo ${id} (Commander Spellbook)`]);
  const fast = cards("fast_mana_game_changers", "too_many_fast_mana_game_changers");
  return {
    gameChangers: [...cards("game_changers", "many_game_changers", "too_many_game_changers"), ...fast],
    fastManaGameChangers: fast,
    massLandDenial: cards("mass_land_denial"),
    extraTurns: cards("extra_turn_cards"),
    unlikelyExtraTurns: cards("unlikely_extra_turns"),
    twoCardCombos: variants("two_card_combo"),
    contextualCombos: variants("contextual_two_card_combo"),
    extraTurnCombos: variants("infinite_extra_turns"),
  };
}

// Deckliste aus einem Link (Moxfield, Archidekt, TappedOut …) über Commander
// Spellbook, das die gängigen Seiten ausliest.
export type DeckList = { commanders: Array<{ card: string; quantity: number }>; main: Array<{ card: string; quantity: number }> };

export async function cardListFromUrl(url: string): Promise<DeckList | null> {
  try {
    const res = await fetch(
      `https://backend.commanderspellbook.com/card-list-from-url?${new URLSearchParams({ url })}`,
      { headers: { "User-Agent": "MagicCollectionApp/1.0" }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return { commanders: data?.commanders ?? [], main: data?.main ?? [] };
  } catch {
    return null;
  }
}
