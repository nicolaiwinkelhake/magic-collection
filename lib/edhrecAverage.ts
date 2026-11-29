// EDHREC-Durchschnitts-Deck: je Commander (und Thema/Budget) die Karten, die
// in den gesammelten Decks am häufigsten vorkommen – zu einer spielbaren
// 100-Karten-Liste zusammengestellt. Gecacht wie alle EDHREC-Seiten.
import type { SupabaseClient } from "@supabase/supabase-js";
import { cachedPage, commanderSlug, type RawPage } from "@/lib/edhrec";
import { normalizeSub } from "@/lib/edhrecPage";

export type AverageSection = { type: string; label: string; cards: Array<{ name: string; qty: number }> };
export type AverageDeck = {
  slug: string;
  sub: string;
  commanders: string[];
  sections: AverageSection[];
  /** Karten inkl. Commander */
  total: number;
  /** aus wie vielen Decks gemittelt (falls angegeben) */
  numDecks: number | null;
};

const TYPE_LABEL: Record<string, string> = {
  Commander: "Commander",
  Creature: "Kreaturen",
  Instant: "Spontanzauber",
  Sorcery: "Hexereien",
  Artifact: "Artefakte",
  Enchantment: "Verzauberungen",
  Planeswalker: "Planeswalker",
  Battle: "Schlachten",
  Land: "Länder",
  "Basic Land": "Standardländer",
};
const ORDER = ["Creature", "Instant", "Sorcery", "Artifact", "Enchantment", "Planeswalker", "Battle", "Land", "Basic Land"];

type RawAverage = {
  deck?: { commander?: string[]; cards?: Record<string, Array<[string, number]>> };
  container?: { json_dict?: { card?: { num_decks?: number } } };
  num_decks_avg?: number;
};

/** Rohdaten → Abschnitte nach Kartentyp (rein, getestet). */
export function parseAverageDeck(raw: unknown, slug: string, sub: string): AverageDeck | null {
  const r = raw as RawAverage | null;
  const cards = r?.deck?.cards;
  if (!cards || typeof cards !== "object") return null;
  const commanders = (r?.deck?.commander ?? []).filter((n): n is string => typeof n === "string");
  const sections: AverageSection[] = Object.entries(cards)
    .map(([type, list]) => ({
      type,
      label: TYPE_LABEL[type] ?? type,
      cards: (Array.isArray(list) ? list : [])
        .filter((e): e is [string, number] => Array.isArray(e) && typeof e[0] === "string")
        .filter(([name]) => !commanders.includes(name))
        .map(([name, qty]) => ({ name, qty: Math.max(1, Math.floor(Number(qty) || 1)) })),
    }))
    .filter((s) => s.cards.length)
    .sort((a, b) => (ORDER.indexOf(a.type) + 1 || 99) - (ORDER.indexOf(b.type) + 1 || 99));
  if (!sections.length) return null;
  const total = commanders.length + sections.reduce((n, s) => n + s.cards.reduce((m, c) => m + c.qty, 0), 0);
  const numDecks = r?.container?.json_dict?.card?.num_decks ?? null;
  return { slug, sub, commanders, sections, total, numDecks };
}

/** Durchschnitts-Deck laden (EDHREC, 7 Tage gecacht). */
export async function getAverageDeck(supabase: SupabaseClient, commanderNames: string[], sub = ""): Promise<AverageDeck | null> {
  const slug = commanderSlug(commanderNames);
  if (!slug) return null;
  const s = normalizeSub(sub);
  const path = s ? `${slug}/${s}` : slug;
  return cachedPage(supabase, `edhrec:average:v1:${path}`, `average-decks/${path}`, (raw: RawPage) => parseAverageDeck(raw, slug, s) as AverageDeck);
}

/** Textliste "1 Name" je Zeile (für Kopieren/Import anderswo). */
export function averageDeckText(deck: Pick<AverageDeck, "commanders" | "sections">): string {
  return [...deck.commanders.map((c) => `1 ${c}`), ...deck.sections.flatMap((s) => s.cards.map((c) => `${c.qty} ${c.name}`))].join("\n");
}
