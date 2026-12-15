import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildFromCollections, UUID, type TradeItemRow } from "@/lib/tradeItemsServer";
import { notify } from "@/lib/push";
import { messages, nameOf } from "@/lib/pushMessages";

export async function POST(request: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const { note } = body;

  // Nur Karten aus Sammlungen: { partnerId, receiveCards: [{id, quantity}],
  // giveCards: [{id, quantity}], name?, note? }
  if (typeof body.partnerId !== "string" || !UUID.test(body.partnerId)) {
    return NextResponse.json({ error: "Handelspartner fehlt" }, { status: 400 });
  }
  const partnerId: string = body.partnerId;

  if (partnerId === user.id) {
    return NextResponse.json(
      { error: "Du kannst nicht mit dir selbst handeln" },
      { status: 400 }
    );
  }

  // Nur mit bestätigten Freunden handeln
  const { data: friendship } = await supabase
    .from("friendships")
    .select("id")
    .eq("status", "accepted")
    .or(
      `and(user_id.eq.${user.id},friend_id.eq.${partnerId}),and(user_id.eq.${partnerId},friend_id.eq.${user.id})`
    )
    .limit(1);

  if (!friendship?.length) {
    return NextResponse.json(
      { error: "Trades sind nur mit bestätigten Freunden möglich" },
      { status: 403 }
    );
  }

  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  const built = await buildFromCollections(supabase, user.id, partnerId, body.giveCards, body.receiveCards);
  if ("error" in built) return NextResponse.json({ error: built.error }, { status: built.status });
  if (!built.items.length) return NextResponse.json({ error: "Mindestens eine Karte wählen" }, { status: 400 });
  return insertTrade(supabase, user.id, partnerId, note, name, built.items, user.email);
}

type Supabase = ReturnType<typeof createClient>;

// Trade + Positionen anlegen; scheitern die Positionen, wird der Trade
// wieder entfernt.
async function insertTrade(
  supabase: Supabase,
  userId: string,
  partnerId: string,
  note: unknown,
  name: string,
  items: TradeItemRow[],
  fromEmail?: string,
) {
  const { data: trade, error: tradeError } = await supabase
    .from("trades")
    .insert({
      proposer_id: userId,
      partner_id: partnerId,
      awaiting_id: partnerId,
      name: name || null,
      note: typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : null,
    })
    .select()
    .single();

  if (tradeError) {
    return NextResponse.json({ error: tradeError.message }, { status: 500 });
  }

  const { error: itemsError } = await supabase
    .from("trade_items")
    .insert(items.map((i) => ({ ...i, trade_id: trade.id })));

  if (itemsError) {
    await supabase.from("trades").delete().eq("id", trade.id);
    return NextResponse.json({ error: itemsError.message }, { status: 500 });
  }

  const count = (from: string) => items.filter((i) => i.from_user_id === from).reduce((n, i) => n + i.quantity, 0);
  await notify([partnerId], messages.tradeRequest(nameOf(fromEmail), count(userId), count(partnerId)));

  return NextResponse.json({ tradeId: trade.id });
}

