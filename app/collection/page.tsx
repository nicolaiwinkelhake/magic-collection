import { createClient } from "@/lib/supabase/server";
import { labelFolders } from "@/lib/folderLabels";
import { redirect } from "next/navigation";
import { CollectionClient } from "@/components/CollectionClient";
import { selectAll } from "@/lib/supabase/selectAll";
import { loadErrorText, retryTransient } from "@/lib/dbErrors";
import type { Card } from "@/lib/types";
import { attachFolders } from "@/lib/folders";
import { loadFolderEntries } from "@/lib/folderEntries";
import { deckDisplayName } from "@/lib/deckTypes";
import { deckUsage, fromUsageRows, loadDeckUsageRows } from "@/lib/deckUsage";

export default async function CollectionPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // Alles gleichzeitig laden (statt nacheinander) – spart je Abfrage einen
  // Hin- und Rückweg zur Datenbank. Karten seitenweise: ohne Blättern zeigte
  // die Sammlung max. 1000 Einträge.
  let cards: Card[] = [];
  let error: { message: string } | null = null;
  const [loaded, { data: folders }, entries, { data: decks }, deckCards] = await Promise.all([
    // Ist die Datenbank kurz ausgelastet (Zeitlimit), einmal still neu versuchen.
    retryTransient(() =>
      selectAll<Card>(() => supabase.from("cards").select("*").order("name", { ascending: true }).order("id")),
    ).catch((e) => {
      error = { message: loadErrorText(e instanceof Error ? e.message : "Unbekannter Fehler") };
      return [] as Card[];
    }),
    // Eigene Ordner + Zuordnungen (eine Karte kann in mehreren Ordnern
    // stehen). Fehlen die Tabellen noch, bleibt alles leer.
    supabase.from("folders").select("id, name, created_at, parent_id").order("name"),
    loadFolderEntries(supabase, "card"),
    supabase.from("decks").select("id, name, is_test").eq("user_id", user.id),
    // In welchen Decks, Side Decks und Testdecks steckt welche Karte? (Anzeige in der Sammlung)
    loadDeckUsageRows(supabase, user.id),
  ]);
  cards = loaded;
  cards = attachFolders(cards, entries);
  const usage = fromUsageRows(deckCards);
  const uses = deckUsage(usage.deckCards, usage.decks, cards);

  return (
    <CollectionClient
      initialCards={cards ?? []}
      loadError={(error as { message: string } | null)?.message}
      initialFolders={labelFolders(folders ?? [])}
      deckUses={uses}
      decks={(decks ?? [])
        .map((d) => ({ id: d.id, name: deckDisplayName(d) }))
        .sort((a, b) => a.name.localeCompare(b.name, "de"))}
    />
  );
}
