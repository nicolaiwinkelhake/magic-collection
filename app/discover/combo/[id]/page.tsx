import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ComboDetailClient } from "@/components/ComboDetailClient";

// Combo-Detail: Karten, passende Decks mit Tauschvorschlägen, Spielanleitung.
export default async function ComboPage({ params }: { params: { id: string } }) {
  const {
    data: { user },
  } = await createClient().auth.getUser();
  if (!user) redirect("/login");
  return <ComboDetailClient id={params.id} />;
}
