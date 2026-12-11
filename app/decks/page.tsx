import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { DecksClient } from "@/components/DecksClient";
import { loadDeckOverview } from "@/lib/loadDeckOverview";

export default async function DecksPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { decks, stats } = await loadDeckOverview(supabase, user.id, false);

  return <DecksClient initialDecks={decks} stats={stats} />;
}
