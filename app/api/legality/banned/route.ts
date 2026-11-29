import { requireUser, unauthorized } from "@/lib/apiAuth";
import { cachedSearch } from "@/lib/scryfallCache";

export const dynamic = "force-dynamic";

// Commander-Bannliste (Kartennamen) von Scryfall, 3 Tage gecacht.
export async function GET() {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();
  const cards = await cachedSearch(supabase, "banned:commander", { order: "name", limit: 300, ttlDays: 3 });
  const names = Array.from(new Set(cards.map((c) => c.name)));
  if (!names.length) return Response.json({ error: "Bannliste nicht erreichbar" }, { status: 503 });
  return Response.json({ names }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
