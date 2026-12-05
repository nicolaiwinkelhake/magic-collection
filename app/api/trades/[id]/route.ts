import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { notify } from "@/lib/push";
import { messages, nameOf } from "@/lib/pushMessages";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
  }

  // "accept" (optional itemIds: nur diese Karten; Einigung, keine Kartenbewegung)
  // | "complete" (Karten umbuchen) | "decline" (offen: ablehnen/zurückziehen,
  // angenommen: absagen) | "remove_item" (itemId)
  const body = await request.json().catch(() => ({}));
  const action = body.action;
  const isId = (x: unknown): x is string => typeof x === "string" && UUID.test(x);

  if (action === "remove_item") {
    if (!isId(body.itemId)) return NextResponse.json({ error: "Karte fehlt" }, { status: 400 });
    const { data, error } = await supabase.rpc("remove_trade_item", { p_item_id: body.itemId });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ status: data === 0 ? "cancelled" : "pending", left: data });
  }

  if (action === "accept") {
    const itemIds = Array.isArray(body.itemIds) ? body.itemIds.filter(isId) : null;
    if (itemIds && !itemIds.length) return NextResponse.json({ error: "Mindestens eine Karte auswählen" }, { status: 400 });
    const { error } = await supabase.rpc("accept_trade", {
      p_trade_id: params.id,
      ...(itemIds ? { p_item_ids: itemIds } : {}),
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    // Annehmen bewegt noch keine Karten – erst „complete“
    await notifyProposer(supabase, params.id, user.id, messages.tradeAccepted(nameOf(user.email)));
    return NextResponse.json({ status: "accepted" });
  }

  if (action === "complete") {
    const { error } = await supabase.rpc("complete_trade", { p_trade_id: params.id });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await supabase.rpc("snapshot_collection_value");
    await notifyOther(supabase, params.id, user.id, messages.tradeCompleted(nameOf(user.email)));
    return NextResponse.json({ status: "completed" });
  }

  if (action === "decline") {
    const { data: before } = await supabase.from("trades").select("status").eq("id", params.id).maybeSingle();
    const { error } = await supabase.rpc("decline_trade", {
      p_trade_id: params.id,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (before?.status === "accepted") await notifyOther(supabase, params.id, user.id, messages.tradeCancelled(nameOf(user.email)));
    else await notifyProposer(supabase, params.id, user.id, messages.tradeDeclined(nameOf(user.email)));
    return NextResponse.json({ status: "resolved" });
  }

  return NextResponse.json({ error: "Unbekannte Aktion" }, { status: 400 });
}

// Der Anfragende erfährt, wie sein Partner entschieden hat (nicht, wenn er
// seinen eigenen Trade zurückzieht).
async function notifyProposer(
  supabase: ReturnType<typeof createClient>,
  tradeId: string,
  actorId: string,
  msg: Parameters<typeof notify>[1],
) {
  const { data } = await supabase.from("trades").select("proposer_id, partner_id").eq("id", tradeId).maybeSingle();
  if (data && data.partner_id === actorId && data.proposer_id !== actorId) await notify([data.proposer_id], msg);
}

// Die jeweils andere Seite des Trades benachrichtigen.
async function notifyOther(
  supabase: ReturnType<typeof createClient>,
  tradeId: string,
  actorId: string,
  msg: Parameters<typeof notify>[1],
) {
  const { data } = await supabase.from("trades").select("proposer_id, partner_id").eq("id", tradeId).maybeSingle();
  if (!data) return;
  const other = data.proposer_id === actorId ? data.partner_id : data.proposer_id;
  if (other && other !== actorId) await notify([other], msg);
}
