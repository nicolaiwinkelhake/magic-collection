// Server: Decks bzw. Testdecks samt Kennzahlen für die Übersicht laden.
import { createClient } from "@/lib/supabase/server";
import { selectAll } from "@/lib/supabase/selectAll";
import type { Deck } from "@/lib/deckTypes";
import { deckFace, deckStats, ownedQuantities, type DeckCardLite, type DeckStats } from "@/lib/deckOverview";

export async function loadDeckOverview(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  test: boolean,
): Promise<{ decks: Deck[]; stats: Record<string, DeckStats> }> {
  const { data } = await supabase.from("decks").select("*").eq("is_test", test).order("created_at", { ascending: false });
  const decks = (data ?? []) as Deck[];
  if (!decks.length) return { decks, stats: {} };
  const ids = decks.map((d) => d.id);
  const [cards, owned] = await Promise.all([
    selectAll<DeckCardLite>(() =>
      supabase
        .from("deck_cards")
        .select("deck_id, name, foil, is_commander, price_eur, price_eur_foil, type_line, colors, image_url")
        .in("deck_id", ids)
        .order("id"),
    ),
    selectAll<{ name: string; quantity: number }>(() => supabase.from("cards").select("name, quantity").eq("user_id", userId).order("id")),
  ]);
  return {
    // ohne Commander: Farben und Titelbild aus den Karten
    decks: decks.map((d) => (d.commander_name ? d : { ...d, ...deckFace(cards.filter((c) => c.deck_id === d.id)) })),
    stats: deckStats(cards, ownedQuantities(owned), test),
  };
}
