import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getPrices, type ScryfallCard } from "@/lib/scryfall";
import { resolveCards, ResolveUnavailableError } from "@/lib/resolveCards";
import { deleteInChunks } from "@/lib/deleteInChunks";

export const maxDuration = 60;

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

// Karten ins Side Deck legen.
// Body: { scryfallIds: string[] } (je Eintrag eine Kopie, z. B. aus der Sammlung)
//    oder { entries: [{ name?, scryfallId?, set?, collectorNumber?, quantity?, foil? }] } (Listen-Import)
// Auflösung wie beim Deck-Import: Katalog zuerst, Rest über Scryfall.
// addToCollection: true → die Karten zusätzlich in die Sammlung buchen (Listen-Import;
// vorhandene Mengen werden addiert). Ohne Angabe bleibt die Sammlung unverändert.
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const a = await auth(params.id);
  if ("error" in a) return a.error;
  const body = await request.json().catch(() => ({}));
  type Entry = { name?: string; scryfallId?: string; set?: string; collectorNumber?: string; quantity?: number; foil?: boolean };
  const raw: Entry[] = Array.isArray(body.entries)
    ? body.entries.slice(0, 500)
    : ids(body.scryfallIds).map((id) => ({ scryfallId: id, foil: false }));
  const items = raw
    .map((e, i) => ({
      i,
      name: String(e.name ?? "").trim(),
      scryfallId: typeof e.scryfallId === "string" && UUID.test(e.scryfallId) ? e.scryfallId : undefined,
      set: e.set || undefined,
      collectorNumber: e.collectorNumber || undefined,
      quantity: Math.min(99, Math.max(1, Math.floor(Number(e.quantity) || 1))),
      foil: Boolean(e.foil),
    }))
    .filter((e) => e.name || e.scryfallId);
  if (!items.length) return NextResponse.json({ error: "Keine Karten angegeben" }, { status: 400 });

  let resolved: Map<number, ScryfallCard>;
  try {
    resolved = await resolveCards(items);
  } catch (e) {
    if (e instanceof ResolveUnavailableError)
      return NextResponse.json({ error: "Scryfall ist gerade nicht erreichbar – bitte gleich erneut versuchen." }, { status: 503 });
    throw e;
  }
  const notFound = Array.from(new Set(items.filter((it) => !resolved.has(it.i)).map((it) => it.name || it.scryfallId!)));
  const rows = items.flatMap((it) => {
    const card = resolved.get(it.i);
    if (!card) return [];
    const { eur, eurFoil } = getPrices(card);
    const row = {
      deck_id: params.id,
      user_id: a.user.id,
      scryfall_id: card.id,
      name: card.name,
      image_url: card.image_uris?.normal ?? card.card_faces?.[0]?.image_uris?.normal ?? null,
      mana_cost: card.mana_cost ?? null,
      cmc: card.cmc,
      type_line: card.type_line,
      colors: card.colors ?? [],
      color_identity: card.color_identity ?? card.colors ?? [],
      produced_mana: card.produced_mana ?? [],
      oracle_text: card.oracle_text ?? null,
      price_eur: eur,
      price_eur_foil: eurFoil,
      set_code: card.set ?? null,
      collector_number: card.collector_number ?? null,
      foil: it.foil,
    };
    return Array.from({ length: it.quantity }, () => row);
  });
  if (!rows.length) return NextResponse.json({ error: "Keine der Karten wurde gefunden.", notFound }, { status: 404 });
  const { data: added, error } = await a.supabase.from("deck_side_cards").insert(rows).select("*");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let booked = 0;
  if (body.addToCollection === true) {
    // je Druck + Foil zusammenfassen, bestehende Menge addieren
    const groups = new Map<string, { card: ScryfallCard; foil: boolean; qty: number }>();
    for (const it of items) {
      const card = resolved.get(it.i);
      if (!card) continue;
      const k = `${card.id}_${it.foil}`;
      const g = groups.get(k) ?? { card, foil: it.foil, qty: 0 };
      g.qty += it.quantity;
      groups.set(k, g);
    }
    const { data: existing } = await a.supabase
      .from("cards")
      .select("scryfall_id, foil, quantity")
      .eq("user_id", a.user.id)
      .in("scryfall_id", Array.from(new Set(Array.from(groups.values(), (g) => g.card.id))));
    const have = new Map((existing ?? []).map((r) => [`${r.scryfall_id}_${r.foil}`, r.quantity as number]));
    const collectionRows = Array.from(groups.values(), ({ card, foil, qty }) => {
      const { eur, eurFoil } = getPrices(card);
      return {
        user_id: a.user.id,
        scryfall_id: card.id,
        name: card.name,
        image_url: card.image_uris?.normal ?? card.card_faces?.[0]?.image_uris?.normal ?? null,
        mana_cost: card.mana_cost ?? null,
        cmc: card.cmc,
        type_line: card.type_line,
        colors: card.colors ?? [],
        oracle_text: card.oracle_text ?? null,
        rarity: card.rarity,
        set_code: card.set,
        collector_number: card.collector_number,
        quantity: (have.get(`${card.id}_${foil}`) ?? 0) + qty,
        foil,
        price_eur: eur,
        price_eur_foil: eurFoil,
        price_updated_at: new Date().toISOString(),
      };
    });
    const { error: upsertError } = await a.supabase.from("cards").upsert(collectionRows, { onConflict: "user_id,scryfall_id,foil,language" });
    if (upsertError) console.error("Side-Deck-Import: Sammlung nicht aktualisiert", upsertError);
    else booked = Array.from(groups.values()).reduce((s, g) => s + g.qty, 0);
  }
  return NextResponse.json({ inserted: rows.length, booked, notFound, cards: added ?? [] });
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
  const { error } = await deleteInChunks(list, (chunk) =>
    a.supabase.from("deck_side_cards").delete().in("id", chunk).eq("deck_id", params.id).eq("user_id", a.user.id),
  );
  if (error) return NextResponse.json({ error }, { status: 500 });
  return NextResponse.json({ ok: true });
}
