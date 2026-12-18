import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { notify } from "@/lib/push";
import { messages, nameOf } from "@/lib/pushMessages";
import { buildFromCollections } from "@/lib/tradeItemsServer";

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
  // | "complete" (Karten umbuchen) | "edit" (name, note, removeItemIds,
  // giveCards/receiveCards [{id, quantity}] – nur aus Sammlungen) | "decline" (offen: ablehnen/zurückziehen,
  // angenommen: absagen) | "remove_item" (itemId) | "release_item" (itemId: überbuchte eigene Karte aus vereinbartem Trade) | "delete" (abgelehnt/zurückgezogen:
  // für sich löschen; haben beide gelöscht, wird der Trade entfernt)
  const body = await request.json().catch(() => ({}));
  const action = body.action;
  const isId = (x: unknown): x is string => typeof x === "string" && UUID.test(x);

  if (action === "remove_item") {
    if (!isId(body.itemId)) return NextResponse.json({ error: "Karte fehlt" }, { status: 400 });
    const { data, error } = await supabase.rpc("remove_trade_item", { p_item_id: body.itemId });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ status: data === 0 ? "cancelled" : "pending", left: data });
  }

  // überbuchte eigene Karte aus einem vereinbarten Trade nehmen (mehr vereinbart als vorhanden)
  if (action === "release_item") {
    if (!isId(body.itemId)) return NextResponse.json({ error: "Karte fehlt" }, { status: 400 });
    const { data, error } = await supabase.rpc("release_trade_item", { p_item_id: body.itemId });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await notifyOther(supabase, params.id, user.id, data === 0 ? messages.tradeCancelled(nameOf(user.email)) : messages.tradeItemReleased(nameOf(user.email)));
    return NextResponse.json({ status: data === 0 ? "cancelled" : "accepted", left: data });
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
    await notifyOther(supabase, params.id, user.id, messages.tradeAccepted(nameOf(user.email)));
    return NextResponse.json({ status: "accepted" });
  }

  if (action === "edit") {
    const { data: t } = await supabase.from("trades").select("proposer_id, partner_id").eq("id", params.id).maybeSingle();
    if (!t) return NextResponse.json({ error: "Trade nicht gefunden" }, { status: 404 });
    const other = t.proposer_id === user.id ? t.partner_id : t.proposer_id;
    const fromCols = await buildFromCollections(supabase, user.id, other, body.giveCards, body.receiveCards);
    if ("error" in fromCols) return NextResponse.json({ error: fromCols.error }, { status: fromCols.status });
    const add = fromCols.items.map((i) => ({
      from_user_id: i.from_user_id,
      scryfall_id: i.scryfall_id,
      name: i.name,
      image_url: i.image_url,
      foil: i.foil,
      quantity: i.quantity,
      price: i.price_eur_at_trade,
    }));
    const remove = Array.isArray(body.removeItemIds) ? body.removeItemIds.filter(isId) : [];
    const { data: notifyId, error } = await supabase.rpc("edit_trade", {
      p_trade_id: params.id,
      p_name: typeof body.name === "string" ? body.name : null,
      p_note: typeof body.note === "string" ? body.note : null,
      p_remove: remove,
      p_add: add,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    if (notifyId) await notify([notifyId as string], messages.tradeEdited(nameOf(user.email)));
    return NextResponse.json({ status: "pending", changed: !!notifyId });
  }

  if (action === "complete") {
    const { error } = await supabase.rpc("complete_trade", { p_trade_id: params.id });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await supabase.rpc("snapshot_collection_value");
    await notifyOther(supabase, params.id, user.id, messages.tradeCompleted(nameOf(user.email)));
    return NextResponse.json({ status: "completed" });
  }

  if (action === "delete") {
    const { data, error } = await supabase.rpc("delete_trade", { p_trade_id: params.id });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ status: data });
  }

  if (action === "decline") {
    const { data: before } = await supabase.from("trades").select("status, awaiting_id, partner_id").eq("id", params.id).maybeSingle();
    const { error } = await supabase.rpc("decline_trade", {
      p_trade_id: params.id,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (before?.status === "accepted") await notifyOther(supabase, params.id, user.id, messages.tradeCancelled(nameOf(user.email)));
    else if ((before?.awaiting_id ?? before?.partner_id) === user.id) await notifyOther(supabase, params.id, user.id, messages.tradeDeclined(nameOf(user.email)));
    return NextResponse.json({ status: "resolved" });
  }

  return NextResponse.json({ error: "Unbekannte Aktion" }, { status: 400 });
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
