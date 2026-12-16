// Trade-Positionen bauen (Server): nur aus Sammlungseinträgen (eigene Karten
// bzw. geteilte Sammlung des Partners) – Karten per Name gibt es nicht mehr,
// ein Trade enthält nur Karten, die wirklich in einer Sammlung liegen.
// Genutzt beim Anlegen (/api/trades) und Bearbeiten (/api/trades/[id]).
import type { createClient } from "@/lib/supabase/server";
import { freeByPrint, type Reservation } from "@/lib/tradeMarks";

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

  // Vereinbarte Karten sind vergeben (Migration 068): je Druck nur die freien Exemplare
  const freeOf = async (owner: string, rows: CardRow[]) => {
    const ids = Array.from(new Set(rows.map((r) => r.scryfall_id).filter(Boolean)));
    if (!ids.length) return new Map<string, number>();
    const [all, res] = await Promise.all([
      owner === userId
        ? supabase.from("cards").select("scryfall_id, foil, quantity").eq("user_id", owner).in("scryfall_id", ids)
        : supabase.rpc("shared_collection", { p_owner: owner }).select("scryfall_id, foil, quantity").in("scryfall_id", ids),
      supabase.rpc("trade_reserved", { p_owner: owner }),
    ]);
    return freeByPrint((all.data ?? rows) as CardRow[], (res.data ?? []) as Reservation[]);
  };
  const [freeMine, freeTheirs] = await Promise.all([freeOf(userId, mine), freeOf(partnerId, theirs)]);
  const taken: string[] = [];
  const take = (row: CardRow, qty: number, free: Map<string, number>) => {
    const k = `${row.scryfall_id}|${row.foil ? 1 : 0}`;
    const n = Math.min(qty, row.quantity, free.get(k) ?? row.quantity);
    if (n <= 0) taken.push(row.name);
    else free.set(k, (free.get(k) ?? row.quantity) - n);
    return n;
  };

  const toItem = (row: CardRow, qty: number, from: string): TradeItemRow => ({
    from_user_id: from,
    scryfall_id: row.scryfall_id,
    name: row.name,
    image_url: row.image_url,
    foil: row.foil,
    quantity: qty,
    price_eur_at_trade: row.foil ? row.price_eur_foil ?? row.price_eur : row.price_eur ?? row.price_eur_foil,
  });
  const items: TradeItemRow[] = [];
  let missing = 0;
  for (const g of give) {
    const row = mine.find((m) => m.id === g.id);
    if (!row) missing++;
    else {
      const n = take(row, g.quantity, freeMine);
      if (n > 0) items.push(toItem(row, n, userId));
    }
  }
  for (const r of receive) {
    const row = theirs.find((t) => t.id === r.id);
    if (!row) missing++;
    else {
      const n = take(row, r.quantity, freeTheirs);
      if (n > 0) items.push(toItem(row, n, partnerId));
    }
  }
  if (missing) {
    return { error: "Einige Karten sind nicht (mehr) in der Sammlung – bitte neu laden.", status: 409 };
  }
  if (taken.length) {
    const list = Array.from(new Set(taken)).map((n) => `„${n}“`).join(", ");
    return { error: `${list} ${taken.length === 1 ? "ist" : "sind"} schon in einem anderen vereinbarten Trade und gerade nicht zu haben.`, status: 409 };
  }
  return { items };
}
