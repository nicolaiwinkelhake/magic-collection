// Gespeicherte Suchen: Filter-Kombinationen unter einem Namen (Tabelle saved_searches).
import { DEFAULT_COLOR_MODE, DEFAULT_FILTERS, type FilterState } from "@/lib/cardFilters";
import { isComplete } from "@/lib/advancedFilter";

export type SearchScope = "collection" | "wishlist" | "shared";
export type SavedSearch = { id: string; scope: SearchScope; name: string; filters: FilterState; created_at?: string };

export const MAX_SAVED = 30;
export const MAX_NAME = 40;

/** Nur das, was eine Suche ausmacht: leere/Standardwerte fallen weg, Schlüssel sortiert. */
export function normalizeFilters(f: FilterState): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const src: Record<string, unknown> = { ...f };
  if (!f.colors?.length || src.colorMode === DEFAULT_COLOR_MODE) delete src.colorMode;
  if (f.advanced) {
    const all = f.advanced.all.filter(isComplete).map(({ id: _id, ...r }) => r); // eslint-disable-line @typescript-eslint/no-unused-vars
    const any = f.advanced.any.filter(isComplete).map(({ id: _id, ...r }) => r); // eslint-disable-line @typescript-eslint/no-unused-vars
    src.advanced = all.length || any.length ? { all, any } : undefined;
  }
  if (src.desc == null) delete src.desc;
  delete src.group; // Gruppierung ist Ansicht, nicht Suche
  for (const k of Object.keys(src).sort()) {
    const v = src[k];
    if (v === undefined || v === null || v === "" || v === false) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = Array.isArray(v) ? [...v].sort() : v;
  }
  if (typeof out.search === "string") out.search = (out.search as string).trim();
  if (out.search === "") delete out.search;
  return out;
}

export const sameSearch = (a: FilterState, b: FilterState) => JSON.stringify(normalizeFilters(a)) === JSON.stringify(normalizeFilters(b));

/** Gespeicherten Stand zurück in einen vollständigen Filterzustand */
export const applySaved = (s: SavedSearch): FilterState => ({ ...DEFAULT_FILTERS, ...s.filters });

/** Für die Datenbank: ohne leere Bedingungen */
export function toStored(f: FilterState): FilterState {
  const { advanced, ...rest } = f;
  if (!advanced) return rest;
  const all = advanced.all.filter(isComplete);
  const any = advanced.any.filter(isComplete);
  return all.length || any.length ? { ...rest, advanced: { all, any } } : rest;
}
