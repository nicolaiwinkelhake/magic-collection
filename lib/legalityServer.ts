import type { DeckFormatKey } from "@/lib/deckFormats";
import { COLLECTION_PACE_MS, fetchCollectionWithRetry, sleep } from "@/lib/scryfall";
import { scryfallSearch } from "@/lib/scryfallCache";

const CHUNK = 75;

/**
 * Status von Karten in einem Format, je Scryfall-ID (legal, not_legal, banned,
 * restricted). null = Scryfall nicht erreichbar.
 */
export async function formatStatus(
  ids: string[],
  format: DeckFormatKey,
  commanderIds: string[] = [],
  onProgress?: (done: number, total: number) => void,
): Promise<Record<string, string> | null> {
  const status: Record<string, string> = {};
  const oracleById = new Map<string, string>();
  for (let i = 0; i < ids.length; i += CHUNK) {
    if (i) await sleep(COLLECTION_PACE_MS);
    onProgress?.(i, ids.length);
    const cards = await fetchCollectionWithRetry(ids.slice(i, i + CHUNK).map((id) => ({ id })));
    if (!cards) return null;
    for (const c of cards) {
      const s = c.legalities?.[format];
      if (s) status[c.id] = s;
      if (c.oracle_id) oracleById.set(c.id, c.oracle_id);
    }
  }

  // Pauper Commander: Scryfall führt Uncommon-Commander als "not_legal".
  // Erlaubt ist der Commander, wenn er je als Uncommon erschienen ist.
  if (format === "paupercommander") {
    for (const id of commanderIds) {
      const oracle = oracleById.get(id);
      if (!oracle || status[id] === "banned") continue;
      const uncommon = await scryfallSearch(`oracleid:${oracle} rarity:uncommon`, { limit: 1, unique: "prints" });
      if (!uncommon) return null;
      status[id] = uncommon.length ? "legal" : "not_legal";
    }
  }
  return status;
}
