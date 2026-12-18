import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { StatsClient } from "@/components/StatsClient";
import { selectAll } from "@/lib/supabase/selectAll";
import type { Card } from "@/lib/types";
import { labelFolders } from "@/lib/folderLabels";
import { attachFolders } from "@/lib/folders";
import { loadFolderEntries } from "@/lib/folderEntries";
import { deckDisplayName } from "@/lib/deckTypes";
import { deckUsage, fromUsageRows, loadDeckUsageRows } from "@/lib/deckUsage";

export default async function StatsPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // Alles gleichzeitig laden. Ordner, Zuordnungen und Decks braucht das
  // Kartendetail (Antippen eines Gewinners/Verlierers) wie in der Sammlung.
  const [{ data: history }, loaded, { data: folders }, entries, { data: decks }, deckCards] = await Promise.all([
    supabase
      .from("collection_value_history")
      .select("captured_on, total_value_eur, card_count")
      .order("captured_on", { ascending: true }),
    // Karten für Gewinner/Verlierer und die Einzelkarten-Auswahl
    selectAll<Card>(() => supabase.from("cards").select("*").order("name", { ascending: true }).order("id")),
    supabase.from("folders").select("id, name, created_at, parent_id").order("name"),
    loadFolderEntries(supabase, "card"),
    supabase.from("decks").select("id, name, is_test").eq("user_id", user.id),
    loadDeckUsageRows(supabase, user.id),
  ]);
  const cards = attachFolders(loaded, entries);
  const usage = fromUsageRows(deckCards);
  const uses = deckUsage(usage.deckCards, usage.decks, cards);

  const uniqueCards = Array.from(
    new Map(cards.map((c) => [c.scryfall_id, c.name])).entries()
  ).map(([scryfall_id, name]) => ({ scryfall_id, name }));

  return (
    <StatsClient
      totalHistory={history ?? []}
      cards={uniqueCards}
      owned={cards}
      folders={labelFolders(folders ?? [])}
      deckUses={uses}
      decks={(decks ?? [])
        .map((d) => ({ id: d.id, name: deckDisplayName(d) }))
        .sort((a, b) => a.name.localeCompare(b.name, "de"))}
    />
  );
}
