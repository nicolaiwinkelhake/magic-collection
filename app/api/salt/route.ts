import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/apiAuth";
import { loadSalt } from "@/lib/edhrecSalt";
import { ensureSalt } from "@/lib/edhrecSaltServer";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

// POST { names: string[] } → { salt: { [name]: number } } (Karten ohne Wert fehlen).
// Ist die Tabelle noch leer (erster Aufruf nach dem Einbau), wird sie einmal gefüllt.
export async function POST(request: Request) {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();
  const body = await request.json().catch(() => ({}));
  const names: string[] = Array.isArray(body.names) ? body.names.filter((n: unknown): n is string => typeof n === "string").slice(0, 400) : [];
  if (!names.length) return NextResponse.json({ salt: {} });

  await ensureSalt(supabase);
  const map = await loadSalt(supabase, names);
  return NextResponse.json({ salt: Object.fromEntries(map) }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
