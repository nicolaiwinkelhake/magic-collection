import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { DecksClient } from "@/components/DecksClient";
import { loadDeckOverview } from "@/lib/loadDeckOverview";

// Testdecks: gleiche Seite wie Decks, nur für Decks zum Ausprobieren.
// Ihre Karten tragen in der Sammlung die Markierung "Test Deck XY".
export default async function TestDecksPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { decks, stats } = await loadDeckOverview(supabase, user.id, true);

  return <DecksClient initialDecks={decks} stats={stats} test />;
}
