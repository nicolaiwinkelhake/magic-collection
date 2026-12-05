import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildFromCollections, buildFromText, UUID, type TradeItemRow } from "@/lib/tradeItemsServer";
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
  const { partnerEmail, give, receive, note } = body;

  // Direkt aus Sammlungen (geteilte Sammlung → "Trade anfragen"):
  // { partnerId, receiveCards: [{id, quantity}], giveCards: [{id, quantity}], note }
  const structured = Array.isArray(body.receiveCards) || Array.isArray(body.giveCards);

  // Partner auflösen
  let partnerId: string;
  if (structured) {
    if (typeof body.partnerId !== "string" || !UUID.test(body.partnerId)) {
      return NextResponse.json({ error: "Handelspartner fehlt" }, { status: 400 });
    }
    partnerId = body.partnerId;
  } else {
    const { data: found } = await supabase.rpc("find_user_by_email", {
      search_email: (partnerEmail ?? "").trim(),
    });
    if (!found?.length) {
      return NextResponse.json(
        { error: "Kein Nutzer mit dieser E-Mail gefunden" },
        { status: 404 }
      );
    }
    partnerId = found[0].id;
  }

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
  const items: TradeItemRow[] = [];
  if (structured) {
    const built = await buildFromCollections(supabase, user.id, partnerId, body.giveCards, body.receiveCards);
    if ("error" in built) return NextResponse.json({ error: built.error }, { status: built.status });
    items.push(...built.items);
  }
  const text = await buildFromText(give, receive, user.id, partnerId);
  items.push(...text.items);
  if (!items.length) {
    return NextResponse.json(
      { error: text.notFound.length ? `Keine Karten gefunden: ${text.notFound.join(", ")}` : "Mindestens eine Karte angeben" },
      { status: 400 }
    );
  }
  return insertTrade(supabase, user.id, partnerId, note, name, items, text.notFound, user.email);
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
  notFound: string[],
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

  return NextResponse.json({ tradeId: trade.id, notFound });
}

