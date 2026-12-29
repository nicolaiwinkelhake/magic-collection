import { requireUser, unauthorized } from "@/lib/apiAuth";
import { isDeckFormat } from "@/lib/deckFormats";
import { COLLECTION_PACE_MS, fetchCollectionWithRetry, sleep } from "@/lib/scryfall";
import { scryfallSearch } from "@/lib/scryfallCache";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CHUNK = 75;
const UUID = /^[0-9a-f-]{36}$/i;

// Status der Karten in einem Format, je Scryfall-ID. Body: { format, ids, commanderIds }.
// Antwort: { status: { [id]: "legal" | "not_legal" | "banned" | "restricted" } }
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();

  const body = (await request.json().catch(() => ({}))) as { format?: unknown; ids?: unknown; commanderIds?: unknown };
  if (!isDeckFormat(body.format)) return Response.json({ error: "Unbekanntes Format" }, { status: 400 });
  const clean = (v: unknown) =>
    Array.from(new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && UUID.test(x))));
  const ids = clean(body.ids).slice(0, 300);
  const commanderIds = clean(body.commanderIds).slice(0, 2);

  const status: Record<string, string> = {};
  const oracleById = new Map<string, string>();
  for (let i = 0; i < ids.length; i += CHUNK) {
    if (i) await sleep(COLLECTION_PACE_MS);
    const cards = await fetchCollectionWithRetry(ids.slice(i, i + CHUNK).map((id) => ({ id })));
    if (!cards) return Response.json({ error: "Kartenpool nicht erreichbar" }, { status: 503 });
    for (const c of cards) {
      const s = c.legalities?.[body.format];
      if (s) status[c.id] = s;
      if (c.oracle_id) oracleById.set(c.id, c.oracle_id);
    }
  }

  // Pauper Commander: Scryfall führt Uncommon-Commander als "not_legal".
  // Erlaubt ist der Commander, wenn er je als Uncommon erschienen ist.
  if (body.format === "paupercommander") {
    for (const id of commanderIds) {
      const oracle = oracleById.get(id);
      if (!oracle || status[id] === "banned") continue;
      const uncommon = await scryfallSearch(`oracleid:${oracle} rarity:uncommon`, { limit: 1, unique: "prints" });
      if (!uncommon) return Response.json({ error: "Kartenpool nicht erreichbar" }, { status: 503 });
      status[id] = uncommon.length ? "legal" : "not_legal";
    }
  }

  return Response.json({ status });
}
