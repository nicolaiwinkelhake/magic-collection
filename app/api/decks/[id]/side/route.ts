import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Side Deck eines Decks (Migration 059). Karten hier zählen nicht zum Deck
// (Anzahl, Analyse, Legalität, Deckwert) und reservieren keine Sammlungskarten.
const UUID = /^[0-9a-f-]{36}$/i;
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && UUID.test(x)).slice(0, 500) : []);

async function auth(deckId: string) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 }) } as const;
  const { data: deck } = await supabase.from("decks").select("id").eq("id", deckId).eq("user_id", user.id).maybeSingle();
  if (!deck) return { error: NextResponse.json({ error: "Deck nicht gefunden" }, { status: 404 }) } as const;
  return { supabase, user } as const;
}

// Karten aus dem Katalog ins Side Deck legen. Body: { scryfallIds: string[] } (je Eintrag eine Kopie)
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const a = await auth(params.id);
  if ("error" in a) return a.error;
  const body = await request.json().catch(() => ({}));
  const wanted = ids(body.scryfallIds);
  if (!wanted.length) return NextResponse.json({ error: "Keine Karten angegeben" }, { status: 400 });
  const { data: found, error: e1 } = await a.supabase
    .from("catalog_cards")
    .select("id, name, image_url, mana_cost, cmc, type_line, colors, color_identity, produced_mana, oracle_text, eur, eur_foil, set, collector_number")
    .in("id", Array.from(new Set(wanted)));
  if (e1) return NextResponse.json({ error: e1.message }, { status: 500 });
  const byId = new Map((found ?? []).map((c) => [c.id as string, c]));
  const rows = wanted.flatMap((id) => {
    const c = byId.get(id);
    return c
      ? [
          {
            deck_id: params.id,
            user_id: a.user.id,
            scryfall_id: c.id,
            name: c.name,
            image_url: c.image_url,
            mana_cost: c.mana_cost,
            cmc: c.cmc,
            type_line: c.type_line,
            colors: c.colors,
            color_identity: c.color_identity,
            produced_mana: c.produced_mana,
            oracle_text: c.oracle_text,
            price_eur: c.eur,
            price_eur_foil: c.eur_foil,
            set_code: c.set,
            collector_number: c.collector_number,
          },
        ]
      : [];
  });
  if (!rows.length) return NextResponse.json({ error: "Karte nicht im Katalog gefunden" }, { status: 404 });
  const { data, error } = await a.supabase.from("deck_side_cards").insert(rows).select("*");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ cards: data ?? [] });
}

// Verschieben. Body: { ids: string[], to: "side" | "main" } – "side": Deckkarten-IDs, "main": Side-Deck-IDs
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const a = await auth(params.id);
  if ("error" in a) return a.error;
  const body = await request.json().catch(() => ({}));
  const list = ids(body.ids);
  const to = body.to === "main" ? "main" : body.to === "side" ? "side" : null;
  if (!list.length || !to) return NextResponse.json({ error: "Karten oder Ziel fehlen" }, { status: 400 });
  const { data, error } = await a.supabase.rpc("move_deck_cards", { p_deck: params.id, p_ids: list, p_to: to });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const [main, side] = await Promise.all([
    a.supabase.from("deck_cards").select("*").eq("deck_id", params.id).order("is_commander", { ascending: false }).order("name"),
    a.supabase.from("deck_side_cards").select("*").eq("deck_id", params.id).order("name"),
  ]);
  return NextResponse.json({ moved: data ?? 0, cards: main.data ?? [], side: side.data ?? [] });
}

// Aus dem Side Deck löschen. Body: { ids: string[] }
export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  const a = await auth(params.id);
  if ("error" in a) return a.error;
  const body = await request.json().catch(() => ({}));
  const list = ids(body.ids);
  if (!list.length) return NextResponse.json({ error: "Keine Karten angegeben" }, { status: 400 });
  const { error } = await a.supabase.from("deck_side_cards").delete().in("id", list).eq("deck_id", params.id).eq("user_id", a.user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
