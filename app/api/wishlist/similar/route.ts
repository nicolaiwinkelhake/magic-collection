import { requireUser, unauthorized } from "@/lib/apiAuth";
import { selectAll } from "@/lib/supabase/selectAll";
import { loadDeckUsageRows, usesByName } from "@/lib/deckUsage";
import { cardKey } from "@/lib/wishlistMatch";
import { similarForWishes, type SimilarInput } from "@/lib/similarCards";
import type { CardRole } from "@/lib/cardRoles";
import type { SimilarHit } from "@/lib/useSimilarCards";

export const maxDuration = 30;

// GET → { similar: { [cardKey(Wunschname)]: SimilarHit[] } }
// Ähnliche Karten aus der eigenen Sammlung zu jedem Wunsch. Rollen nur aus dem
// Cache card_roles (kein Scryfall-Abruf hier – die Oracle-Muster in
// lib/similarCards.ts decken die übrigen Karten ab).
export async function GET() {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();

  type WishRow = { name: string; scryfall_id: string | null };
  type CardRow = SimilarInput & {
    id: string;
    name_de: string | null;
    scryfall_id: string | null;
    image_url: string | null;
    mana_cost: string | null;
    for_trade: boolean | null;
    quantity: number | null;
  };
  type CatRow = { id: string; name: string; type_line: string | null; oracle_text: string | null; cmc: number | null; color_identity: string[] | null };

  let wishes: WishRow[];
  let cards: CardRow[];
  try {
    [wishes, cards] = await Promise.all([
      selectAll<WishRow>(() => supabase.from("wishlist").select("name, scryfall_id").eq("user_id", user.id).order("id")),
      selectAll<CardRow>(() =>
        supabase
          .from("cards")
          .select("id, name, name_de, scryfall_id, image_url, mana_cost, type_line, oracle_text, cmc, color_identity, for_trade, quantity")
          .eq("user_id", user.id)
          .order("id"),
      ),
    ]);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
  if (!wishes.length || !cards.length) return Response.json({ similar: {} });

  // Kartendaten der Wünsche aus dem Katalog
  const ids = Array.from(new Set(wishes.map((w) => w.scryfall_id).filter((x): x is string => !!x)));
  const chunks = <T,>(arr: T[], n: number) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
  const catalog = new Map<string, CatRow>();
  const catRes = await Promise.all(
    chunks(ids, 200).map((c) => supabase.from("catalog_cards").select("id, name, type_line, oracle_text, cmc, color_identity").in("id", c)),
  );
  for (const { data } of catRes) for (const r of (data ?? []) as CatRow[]) catalog.set(r.id, r);
  const wishInputs: SimilarInput[] = [];
  for (const w of wishes) {
    const c = w.scryfall_id ? catalog.get(w.scryfall_id) : undefined;
    if (c) wishInputs.push({ name: w.name, type_line: c.type_line, oracle_text: c.oracle_text, cmc: c.cmc, color_identity: c.color_identity });
  }

  // Sammlung je Karte (Name) zusammenfassen – verschiedene Drucke zählen zusammen
  const byKey = new Map<string, CardRow & { total: number; anyForTrade: boolean }>();
  for (const c of cards) {
    const k = cardKey(c.name);
    const prev = byKey.get(k);
    if (prev) {
      prev.total += Math.max(1, c.quantity ?? 1);
      prev.anyForTrade ||= !!c.for_trade;
      if (!prev.image_url && c.image_url) prev.image_url = c.image_url;
    } else byKey.set(k, { ...c, total: Math.max(1, c.quantity ?? 1), anyForTrade: !!c.for_trade });
  }
  const own = Array.from(byKey.values());

  // Rollen-Cache + Deck-Belegung
  const names = Array.from(new Set([...wishInputs.map((w) => w.name), ...own.map((c) => c.name)]));
  const [roleRes, usageRows] = await Promise.all([
    Promise.all(chunks(names, 150).map((c) => supabase.from("card_roles").select("name, roles").in("name", c))),
    loadDeckUsageRows(supabase, user.id),
  ]);
  const roles = new Map<string, CardRole[]>();
  for (const { data } of roleRes) for (const r of data ?? []) roles.set(r.name as string, r.roles as CardRole[]);
  const uses = usesByName(usageRows, own.map((c) => c.name));
  // Ganz verbaut = alle Exemplare stecken in Decks/Side Decks
  const busy = (c: SimilarInput) => {
    const row = byKey.get(cardKey(c.name));
    const used = (uses[cardKey(c.name)] ?? []).reduce((s, u) => s + u.count, 0);
    return !!row && used >= row.total;
  };

  const result = similarForWishes(wishInputs, own, { roles, busy, limit: 6 });
  const similar: Record<string, SimilarHit[]> = {};
  for (const [wishName, hits] of result) {
    similar[cardKey(wishName)] = hits.map((h) => ({
      name: h.card.name,
      name_de: h.card.name_de || null,
      image_url: h.card.image_url,
      mana_cost: h.card.mana_cost,
      reason: h.reason,
      details: h.details,
      quantity: h.card.total,
      forTrade: h.card.anyForTrade,
      uses: uses[cardKey(h.card.name)] ?? [],
    }));
  }
  return Response.json({ similar });
}
