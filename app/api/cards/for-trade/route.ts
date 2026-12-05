import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/apiAuth";

// POST { ids: string[], value: boolean } – eigene Einträge zum Tauschen freigeben bzw. zurücknehmen.
export async function POST(request: Request) {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();
  const body = await request.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body.ids) ? body.ids.filter((x: unknown): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)) : [];
  if (!ids.length) return NextResponse.json({ error: "Keine Karten angegeben" }, { status: 400 });
  const value = Boolean(body.value);
  for (let i = 0; i < ids.length; i += 300) {
    const { error } = await supabase.from("cards").update({ for_trade: value }).eq("user_id", user.id).in("id", ids.slice(i, i + 300));
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ updated: ids.length, value });
}
