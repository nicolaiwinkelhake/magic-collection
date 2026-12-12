// Filtern und Sortieren einer Kartenliste (rein, getestet) – gemeinsam für
// die eigene und die geteilte Sammlung sowie den Trade-Browser. Der Katalog
// filtert dieselben Kriterien in der Datenbank (catalog_browse, Migration 057).
import type { GroupKey } from "@/lib/collectionGroups";
import { advancedRuleCount, colorTest, matchesAdvanced, type AdvancedFilter, type AdvOp } from "@/lib/advancedFilter";

export type SortKey = "newest" | "name" | "color" | "cmc" | "price" | "set" | "popular";
/**
 * Farb-Operatoren wie in MS Dynamics: Ist gleich · Ist ungleich · Enthält ·
 * Enthält nicht · Innerhalb von (Farbidentität passt in diese Farben – Commander).
 */
export type ColorMode = "exact" | "notequal" | "contains" | "without" | "identity";
export const COLOR_MODE_LABEL: Record<ColorMode, string> = {
  exact: "Ist gleich",
  notequal: "Ist ungleich",
  contains: "Enthält",
  without: "Enthält nicht",
  identity: "Innerhalb von",
};
/** Standard ist „Enthält“ (Rot antippen = alle Karten mit Rot). */
export const DEFAULT_COLOR_MODE: ColorMode = "contains";
export const colorModeOf = (f: Pick<FilterState, "colorMode">): ColorMode =>
  f.colorMode && f.colorMode in COLOR_MODE_LABEL ? f.colorMode : DEFAULT_COLOR_MODE;
export type PriceBand = "lt1" | "1to5" | "5to20" | "gt20";
export type TypeKey = "creature" | "instant" | "sorcery" | "artifact" | "enchantment" | "planeswalker" | "land" | "legendary";

export type FilterState = {
  search: string;
  /** auch Typzeile und Regeltext durchsuchen (z. B. "flying", "draw a card") */
  inText?: boolean;
  colors: string[];
  colorMode?: ColorMode;
  /** Kartentypen (ODER); „Legendär“ schränkt zusätzlich ein (UND) */
  types?: TypeKey[];
  /** Manawerte, 6 = 6 und mehr */
  cmc?: number[];
  rarities?: string[];
  prices?: PriceBand[];
  /** "" = alle, "none" = in keinem Deck, sonst Deck-ID */
  deck?: string;
  /** nur Karten, die man mindestens zweimal hat (über alle Drucke) */
  dupes?: boolean;
  /** nur zum Tauschen freigegebene Karten (Migration 052) */
  forTrade?: boolean;
  set: string;
  sort: SortKey;
  /** Reihenfolge; ohne Angabe die übliche der Sortierung (defaultDesc) */
  desc?: boolean;
  group: GroupKey;
  /** Erweiterte Suche (Bedingungen wie in Dynamics) – zusätzlich zu den einfachen Filtern */
  advanced?: AdvancedFilter;
};

export const DEFAULT_FILTERS: FilterState = {
  search: "",
  colors: [],
  set: "",
  sort: "color",
  group: "none",
};

export const TYPE_OPTIONS: Array<{ key: TypeKey; label: string }> = [
  { key: "creature", label: "Kreatur" },
  { key: "instant", label: "Spontanzauber" },
  { key: "sorcery", label: "Hexerei" },
  { key: "artifact", label: "Artefakt" },
  { key: "enchantment", label: "Verzauberung" },
  { key: "planeswalker", label: "Planeswalker" },
  { key: "land", label: "Land" },
  { key: "legendary", label: "Legendär" },
];

export const PRICE_OPTIONS: Array<{ key: PriceBand; label: string }> = [
  { key: "lt1", label: "unter 1 €" },
  { key: "1to5", label: "1–5 €" },
  { key: "5to20", label: "5–20 €" },
  { key: "gt20", label: "über 20 €" },
];

export const SORT_LABEL: Record<SortKey, string> = {
  newest: "Neueste",
  name: "Name",
  color: "Farbe",
  cmc: "Manawert",
  price: "Preis",
  set: "Set",
  popular: "Beliebt",
};

/** Übliche Reihenfolge je Sortierung: Neueste und Preis absteigend, sonst aufsteigend. */
export const defaultDesc = (sort: SortKey) => sort === "newest" || sort === "price";
export const isDesc = (f: Pick<FilterState, "sort" | "desc">) => f.desc ?? defaultDesc(f.sort);

/** Anzahl aktiver Filter (ohne Suche, Sortierung, Gruppierung) – für das Abzeichen am Filter-Knopf. */
export function activeFilterCount(f: FilterState): number {
  return (
    (f.colors.length ? 1 : 0) +
    (f.types?.length ? 1 : 0) +
    (f.cmc?.length ? 1 : 0) +
    (f.rarities?.length ? 1 : 0) +
    (f.prices?.length ? 1 : 0) +
    (f.deck ? 1 : 0) +
    (f.dupes ? 1 : 0) +
    (f.forTrade ? 1 : 0) +
    (f.set ? 1 : 0) +
    advancedRuleCount(f.advanced)
  );
}

/** Alle Filter zurücksetzen; Sortierung, Gruppierung und Suchmodus bleiben. */
export function resetFilters(f: FilterState): FilterState {
  return { ...DEFAULT_FILTERS, inText: f.inText, sort: f.sort, desc: f.desc, group: f.group };
}

type FilterableCard = {
  id?: string;
  name: string;
  name_de?: string | null;
  rarity: string | null;
  set_code: string | null;
  type_line: string | null;
  colors: string[] | null;
  color_identity?: string[] | null;
  cmc: number | null;
  foil: boolean;
  quantity?: number;
  price_eur: number | null;
  price_eur_foil: number | null;
  oracle_text?: string | null;
  for_trade?: boolean;
  created_at?: string | null;
};

/** Zusatzwissen für den Deck-Filter: Karten-ID → Deck-IDs, in denen sie steckt. */
export type FilterContext = { deckIdsOf?: Record<string, string[]> };

// WUBRG-Reihenfolge: Weiß, Blau, Schwarz, Rot, Grün, Mehrfarbig, Farblos
const COLOR_ORDER: Record<string, number> = { W: 0, U: 1, B: 2, R: 3, G: 4 };
function colorRank(colors: string[] | null): number {
  const c = colors ?? [];
  if (c.length === 0) return 6; // farblos
  if (c.length > 1) return 5; // mehrfarbig
  return COLOR_ORDER[c[0]] ?? 6;
}

export const priceOf = (c: Pick<FilterableCard, "foil" | "price_eur" | "price_eur_foil">) =>
  (c.foil ? c.price_eur_foil ?? c.price_eur : c.price_eur ?? c.price_eur_foil) ?? null;

function inBand(p: number, b: PriceBand): boolean {
  if (b === "lt1") return p < 1;
  if (b === "1to5") return p >= 1 && p < 5;
  if (b === "5to20") return p >= 5 && p < 20;
  return p >= 20;
}

const MODE_OP: Record<ColorMode, AdvOp> = { exact: "eq", notequal: "ne", contains: "contains", without: "notContains", identity: "within" };

function colorsMatch(card: FilterableCard, wanted: string[], mode: ColorMode): boolean {
  // „Innerhalb von“ nutzt die Farbidentität, wo bekannt (sonst die Kartenfarben)
  const own = mode === "identity" ? card.color_identity ?? card.colors ?? [] : card.colors ?? [];
  return colorTest(own, wanted, MODE_OP[mode]);
}

const nameKey = (n: string) => n.split(" // ")[0].trim().toLowerCase();

export function filterAndSortCards<T extends FilterableCard>(cards: T[], filters: FilterState, ctx: FilterContext = {}): T[] {
  const search = filters.search.trim().toLowerCase();
  const words = search.split(/\s+/).filter(Boolean);
  const mainTypes = (filters.types ?? []).filter((t) => t !== "legendary");
  const legendary = filters.types?.includes("legendary") ?? false;
  const cmcs = filters.cmc ?? [];
  const rarities = filters.rarities ?? [];
  const prices = filters.prices ?? [];
  const mode = colorModeOf(filters);
  // Doppelt: Anzahl je Kartenname über alle Drucke und Foil/Nicht-Foil
  let copies: Map<string, number> | null = null;
  if (filters.dupes || filters.advanced?.all.concat(filters.advanced.any).some((r) => r.field === "quantity")) {
    copies = new Map();
    for (const c of cards) copies.set(nameKey(c.name), (copies.get(nameKey(c.name)) ?? 0) + (c.quantity ?? 1));
  }

  const advCtx = {
    price: (c: FilterableCard) => priceOf(c),
    copies: (c: FilterableCard) => copies?.get(nameKey(c.name)) ?? c.quantity ?? 1,
    deckIdsOf: ctx.deckIdsOf,
  };
  const result = cards.filter((card) => {
    if (search && !card.name.toLowerCase().includes(search) && !card.name_de?.toLowerCase().includes(search)) {
      // Suche im Kartentext: alle Wörter müssen in Typzeile oder Regeltext vorkommen
      if (!filters.inText) return false;
      const text = `${card.type_line ?? ""}\n${card.oracle_text ?? ""}`.toLowerCase();
      if (!words.every((w) => text.includes(w))) return false;
    }
    if (rarities.length && !rarities.includes(card.rarity ?? "")) return false;
    if (filters.forTrade && !card.for_trade) return false;
    if (filters.set && card.set_code !== filters.set) return false;
    const typeLine = (card.type_line ?? "").toLowerCase();
    if (mainTypes.length && !mainTypes.some((t) => typeLine.includes(t))) return false;
    if (legendary && !typeLine.includes("legendary")) return false;
    if (cmcs.length && !cmcs.includes(Math.min(6, Math.floor(card.cmc ?? 0)))) return false;
    if (prices.length) {
      const p = priceOf(card);
      if (p == null || !prices.some((b) => inBand(p, b))) return false;
    }
    if (!colorsMatch(card, filters.colors, mode)) return false;
    if (filters.deck && ctx.deckIdsOf) {
      const decks = (card.id && ctx.deckIdsOf[card.id]) || [];
      if (filters.deck === "none" ? decks.length > 0 : !decks.includes(filters.deck)) return false;
    }
    if (copies && (copies.get(nameKey(card.name)) ?? 0) < 2) return false;
    if (filters.advanced && !matchesAdvanced(card, filters.advanced, advCtx)) return false;
    return true;
  });

  const desc = isDesc(filters);
  const byName = (a: T, b: T) => a.name.localeCompare(b.name);
  let cmp: (a: T, b: T) => number;
  switch (filters.sort) {
    case "color":
      cmp = (a, b) => colorRank(a.colors) - colorRank(b.colors);
      break;
    case "cmc":
      cmp = (a, b) => (a.cmc ?? 0) - (b.cmc ?? 0);
      break;
    case "price":
      cmp = (a, b) => (priceOf(a) ?? 0) - (priceOf(b) ?? 0);
      break;
    case "set":
      cmp = (a, b) => (a.set_code ?? "").localeCompare(b.set_code ?? "");
      break;
    case "newest":
      cmp = (a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? "");
      break;
    case "name":
      cmp = byName;
      break;
    default:
      cmp = () => 0;
  }
  const dir = desc ? -1 : 1;
  return [...result].sort((a, b) => dir * cmp(a, b) || byName(a, b));
}

/** Set-Kürzel der Karten, sortiert (für den Set-Filter). */
export function setCodes(cards: Array<{ set_code: string | null }>): string[] {
  const codes = new Set<string>();
  for (const c of cards) if (c.set_code) codes.add(c.set_code);
  return [...codes].sort();
}
