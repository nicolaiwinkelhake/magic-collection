// Salt-Werte von EDHREC (rein + Laden). „Salt“ misst, wie sehr eine Karte
// Mitspieler nervt – Durchschnitt einer EDHREC-Umfrage auf einer Skala von
// 0 (gar nicht) bis 4 (sehr). Quelle: Salt-Liste aller bewerteten Karten.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getByName } from "@/lib/edhrecNames";

export const SALT_URL = "https://json.edhrec.com/pages/top/salt-1.json";

export type SaltEntry = { name: string; salt: number };

/** EDHREC-Salt-Seite → Einträge (Name, Salt auf 2 Stellen); doppelte Namen: erster gewinnt. */
export function parseSaltList(json: unknown): SaltEntry[] {
  const root = json as { container?: { json_dict?: { cardlists?: Array<{ cardviews?: Array<{ name?: unknown; salt?: unknown }> }> } } } | null;
  const seen = new Set<string>();
  const out: SaltEntry[] = [];
  for (const list of root?.container?.json_dict?.cardlists ?? []) {
    for (const v of list.cardviews ?? []) {
      if (typeof v.name !== "string" || typeof v.salt !== "number" || !Number.isFinite(v.salt)) continue;
      if (seen.has(v.name)) continue;
      seen.add(v.name);
      out.push({ name: v.name, salt: Math.round(Math.min(4, Math.max(0, v.salt)) * 100) / 100 });
    }
  }
  return out;
}

/** Einordnung eines Karten-Salts für die Anzeige. */
export function saltLevel(salt: number): { label: string; tone: "low" | "mid" | "high" } {
  if (salt >= 2) return { label: "nervt viele", tone: "high" };
  if (salt >= 1.2) return { label: "nervt manche", tone: "mid" };
  return { label: "kaum störend", tone: "low" };
}

/**
 * Einordnung der Salt-Summe eines Decks (Summe der Karten-Salts ohne
 * Standardländer). Eure Decks lagen beim Einbau zwischen 18 und 34.
 */
export function deckSaltLevel(total: number): { label: string; tone: "low" | "mid" | "high" } {
  if (total >= 40) return { label: "sehr salzig – rechnet mit genervten Mitspielern", tone: "high" };
  if (total >= 25) return { label: "etwas salzig", tone: "mid" };
  return { label: "entspannt", tone: "low" };
}

/** Salt je Kartenname aus der Tabelle card_salt (Migration 045). */
export async function loadSalt(supabase: SupabaseClient, names: string[]): Promise<Map<string, number>> {
  const found = new Map<string, number>();
  // Doppelseitige Karten stehen bei EDHREC nur mit der Vorderseite
  const unique = Array.from(new Set(names.flatMap((n) => [n, n.split(" // ")[0]])));
  for (let i = 0; i < unique.length; i += 300) {
    const { data } = await supabase.from("card_salt").select("name, salt").in("name", unique.slice(i, i + 300));
    for (const r of data ?? []) found.set(r.name as string, Number(r.salt));
  }
  const out = new Map<string, number>();
  for (const n of names) {
    const salt = getByName(found, n);
    if (salt !== undefined) out.set(n, salt);
  }
  return out;
}

export async function fetchSaltList(timeoutMs = 60_000): Promise<SaltEntry[]> {
  const res = await fetch(SALT_URL, { signal: AbortSignal.timeout(timeoutMs), headers: { "User-Agent": "MagicCollectionApp/1.0" }, cache: "no-store" });
  if (!res.ok) throw new Error(`EDHREC-Salt-Liste: HTTP ${res.status}`);
  const list = parseSaltList(await res.json());
  if (list.length < 1000) throw new Error(`EDHREC-Salt-Liste unvollständig (${list.length})`);
  return list;
}

/** Tabelle card_salt komplett neu füllen (Service-Role-Client). Gibt die Anzahl zurück. */
export async function refreshSaltTable(db: SupabaseClient): Promise<number> {
  const list = await fetchSaltList();
  const now = new Date().toISOString();
  for (let i = 0; i < list.length; i += 1000) {
    const { error } = await db.from("card_salt").upsert(
      list.slice(i, i + 1000).map((e) => ({ ...e, updated_at: now })),
      { onConflict: "name" },
    );
    if (error) throw new Error(`card_salt: ${error.message}`);
  }
  // Karten, die EDHREC nicht mehr führt, fallen heraus
  await db.from("card_salt").delete().lt("updated_at", now);
  return list.length;
}
