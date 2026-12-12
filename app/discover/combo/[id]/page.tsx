import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ComboDetailClient } from "@/components/ComboDetailClient";

// Combo-Detail: Karten, passende Decks mit Tauschvorschlägen, Spielanleitung.
export default async function ComboPage({ params, searchParams }: { params: { id: string }; searchParams: { deck?: string } }) {
  const {
    data: { user },
  } = await createClient().auth.getUser();
  if (!user) redirect("/login");
  return <ComboDetailClient id={params.id} deckId={typeof searchParams.deck === "string" ? searchParams.deck : null} />;
}
