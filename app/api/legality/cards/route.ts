import { requireUser, unauthorized } from "@/lib/apiAuth";
import { isDeckFormat } from "@/lib/deckFormats";
import { formatStatus } from "@/lib/legalityServer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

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

  const status = await formatStatus(ids, body.format, commanderIds);
  if (!status) return Response.json({ error: "Kartenpool nicht erreichbar" }, { status: 503 });
  return Response.json({ status });
}
