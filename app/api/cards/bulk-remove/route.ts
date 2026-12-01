import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/apiAuth";

// POST { items: [{ id, remove }] } – Mengen eigener Sammlungseinträge verringern,
// bei 0 löschen (Karten per Liste entfernen). Liest die aktuelle Menge selbst,
// damit gleichzeitige Änderungen nicht überschrieben werden.
export async function POST(request: Request) {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();
  const body = await request.json().catch(() => ({}));
  const raw: Array<{ id?: unknown; remove?: unknown }> = Array.isArray(body.items) ? body.items : [];
  const wanted = new Map<string, number>();
  for (const it of raw) {
    const n = Math.floor(Number(it.remove));
    if (typeof it.id === "string" && /^[0-9a-f-]{36}$/i.test(it.id) && n > 0) wanted.set(it.id, (wanted.get(it.id) ?? 0) + n);
  }
  if (!wanted.size) return NextResponse.json({ error: "Keine Karten angegeben" }, { status: 400 });
  if (wanted.size > 1000) return NextResponse.json({ error: "Höchstens 1000 Einträge auf einmal" }, { status: 400 });

  const ids = Array.from(wanted.keys());
  const rows: Array<{ id: string; quantity: number }> = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.from("cards").select("id, quantity").eq("user_id", user.id).in("id", ids.slice(i, i + 200));
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    rows.push(...((data ?? []) as Array<{ id: string; quantity: number }>));
  }

  const toDelete: string[] = [];
  let reduced = 0;
  let removedCards = 0;
  for (const r of rows) {
    const take = Math.min(r.quantity, wanted.get(r.id) ?? 0);
    removedCards += take;
    if (r.quantity - take <= 0) toDelete.push(r.id);
    else {
      const { error } = await supabase.from("cards").update({ quantity: r.quantity - take }).eq("id", r.id).eq("user_id", user.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      reduced++;
    }
  }
  for (let i = 0; i < toDelete.length; i += 200) {
    const { error } = await supabase.from("cards").delete().eq("user_id", user.id).in("id", toDelete.slice(i, i + 200));
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  await supabase.rpc("snapshot_collection_value");
  return NextResponse.json({ deleted: toDelete.length, reduced, removedCards });
}
