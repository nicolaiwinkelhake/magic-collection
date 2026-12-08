import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { DecksClient } from "@/components/DecksClient";

// Testdecks: gleiche Seite wie Decks, nur für Decks zum Ausprobieren.
// Ihre Karten tragen in der Sammlung die Markierung "Test Deck XY".
export default async function TestDecksPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: decks } = await supabase
    .from("decks")
    .select("*")
    .eq("is_test", true)
    .order("created_at", { ascending: false });

  return <DecksClient initialDecks={decks ?? []} test />;
}
