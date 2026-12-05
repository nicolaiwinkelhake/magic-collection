// Trade-Positionen bauen (Server): aus Sammlungseinträgen (eigene Karten bzw.
// geteilte Sammlung des Partners) oder aus Textlisten („2x Sol Ring“).
// Genutzt beim Anlegen (/api/trades) und Bearbeiten (/api/trades/[id]).
import type { createClient } from "@/lib/supabase/server";
import { fetchCardByName, getPrices, sleep } from "@/lib/scryfall";
import { parseDeckList } from "@/lib/parseDeckList";

export const UUID = /^[0-9a-f-]{36}$/i;

type Supabase = ReturnType<typeof createClient>;
export type TradeItemRow = {
  from_user_id: string;
  scryfall_id: string;
  name: string;
  image_url: string | null;
  foil: boolean;
  quantity: number;
  price_eur_at_trade: number | null;
};

type CardRow = {
  id: string;
  scryfall_id: string;
  name: string;
  image_url: string | null;
  foil: boolean;
  quantity: number;
  price_eur: number | null;
  price_eur_foil: number | null;
};

// Positionen aus Sammlungseinträgen: eigene Karten (geben) und Karten aus der
// geteilten Sammlung des Partners (bekommen). Name, Druck und Preis kommen
// aus der Datenbank, Mengen werden auf den Bestand begrenzt.
export async function buildFromCollections(
  supabase: Supabase,
  userId: string,
  partnerId: string,
  giveRaw: unknown,
  receiveRaw: unknown,
): Promise<{ items: TradeItemRow[] } | { error: string; status: number }> {
  const parse = (raw: unknown) =>
    (Array.isArray(raw) ? raw : [])
      .filter((x): x is { id: string; quantity: unknown } => !!x && typeof x.id === "string" && UUID.test(x.id))
      .slice(0, 200)
      .map((x) => ({ id: x.id, quantity: Math.max(1, Math.floor(Number(x.quantity) || 1)) }));
  const give = parse(giveRaw);
  const receive = parse(receiveRaw);
  if (!give.length && !receive.length) return { items: [] };

  const cols = "id, scryfall_id, name, image_url, foil, quantity, price_eur, price_eur_foil";
  let mine: CardRow[] = [];
  if (give.length) {
    const { data, error } = await supabase
      .from("cards")
      .select(cols)
      .eq("user_id", userId)
      .in("id", give.map((g) => g.id));
    if (error) return { error: error.message, status: 500 };
    mine = (data ?? []) as CardRow[];
  }
  let theirs: CardRow[] = [];
  if (receive.length) {
    // Nur sichtbar, wenn der Partner seine Sammlung mit mir teilt
    const { data, error } = await supabase
      .rpc("shared_collection", { p_owner: partnerId })
      .select(cols)
      .in("id", receive.map((r) => r.id));
    if (error) return { error: error.message, status: 500 };
    theirs = (data ?? []) as CardRow[];
  }

  const toItem = (row: CardRow, qty: number, from: string): TradeItemRow => ({
    from_user_id: from,
    scryfall_id: row.scryfall_id,
    name: row.name,
    image_url: row.image_url,
    foil: row.foil,
    quantity: Math.min(qty, row.quantity),
    price_eur_at_trade: row.foil ? row.price_eur_foil ?? row.price_eur : row.price_eur ?? row.price_eur_foil,
  });
  const items: TradeItemRow[] = [];
  for (const g of give) {
    const row = mine.find((m) => m.id === g.id);
    if (row) items.push(toItem(row, g.quantity, userId));
  }
  for (const r of receive) {
    const row = theirs.find((t) => t.id === r.id);
    if (row) items.push(toItem(row, r.quantity, partnerId));
  }
  if (items.length !== give.length + receive.length) {
    return { error: "Einige Karten sind nicht (mehr) in der Sammlung – bitte neu laden.", status: 409 };
  }
  return { items };
}

// Positionen aus Textlisten: eine Karte pro Zeile, per Scryfall aufgelöst.
export async function buildFromText(
  giveText: unknown,
  receiveText: unknown,
  giverId: string,
  otherId: string,
): Promise<{ items: TradeItemRow[]; notFound: string[] }> {
  const giveEntries = parseDeckList(typeof giveText === "string" ? giveText : "");
  const receiveEntries = parseDeckList(typeof receiveText === "string" ? receiveText : "");
  const allNames = Array.from(new Set([...giveEntries, ...receiveEntries].map((e) => e.name)));
  const resolved = new Map<string, Awaited<ReturnType<typeof fetchCardByName>>>();
  for (const name of allNames) {
    resolved.set(name, await fetchCardByName(name));
    await sleep(100);
  }
  const notFound: string[] = [];
  const build = (entries: ReturnType<typeof parseDeckList>, from: string) => {
    const out: TradeItemRow[] = [];
    for (const e of entries) {
      const r = resolved.get(e.name);
      if (!r?.card) {
        if (!notFound.includes(e.name)) notFound.push(e.name);
        continue;
      }
      const { eur, eurFoil } = getPrices(r.card);
      out.push({
        from_user_id: from,
        scryfall_id: r.card.id,
        name: r.card.name,
        image_url: r.imageUrl,
        foil: e.foil,
        quantity: e.quantity,
        price_eur_at_trade: e.foil ? eurFoil ?? eur : eur ?? eurFoil,
      });
    }
    return out;
  };
  return { items: [...build(giveEntries, giverId), ...build(receiveEntries, otherId)], notFound };
}
