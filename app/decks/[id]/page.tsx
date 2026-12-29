import { createClient } from "@/lib/supabase/server";
import { labelFolders } from "@/lib/folderLabels";
import { redirect, notFound } from "next/navigation";
import { DeckDetailClient } from "@/components/DeckDetailClient";
import { selectAll } from "@/lib/supabase/selectAll";
import { deckCardsValue, deckFace, missingCopies, ownedQuantities } from "@/lib/deckOverview";

export const dynamic = "force-dynamic";

export default async function DeckDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams?: { tab?: string };
}) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: deck } = await supabase
    .from("decks")
    .select("*")
    .eq("id", params.id)
    .single();

  if (!deck) notFound();

  const { data: deckCards } = await supabase
    .from("deck_cards")
    .select("*")
    .eq("deck_id", params.id)
    .order("is_commander", { ascending: false })
    .order("name", { ascending: true });

  const { data: sideCards } = await supabase
    .from("deck_side_cards")
    .select("*")
    .eq("deck_id", params.id)
    .order("name", { ascending: true });

  // Welche Deckkarten besitzt der Nutzer bereits in seiner Sammlung?
  const owned = await selectAll<{ name: string; quantity: number }>(() =>
    supabase.from("cards").select("name, quantity").eq("user_id", user.id).order("id")
  );
  const ownedByName = ownedQuantities(owned);
  const missing = missingCopies(deckCards ?? [], ownedByName);

  // Der Deckwert-Snapshot entsteht nachts im Preis-Cron (nicht bei jedem Aufruf).

  const { data: valueHistory } = await supabase
    .from("deck_value_history")
    .select("captured_on, total_value_eur")
    .eq("deck_id", params.id)
    .order("captured_on", { ascending: true });

  // Eigene Ordner: Deck-Importe legen die Karten auch in die Sammlung
  const { data: folders } = await supabase.from("folders").select("id, name, parent_id").order("name");

  return (
    <DeckDetailClient
      deck={deck.commander_name ? deck : { ...deck, ...deckFace(deckCards ?? []) }}
      initialCards={deckCards ?? []}
      sideCards={sideCards ?? []}
      missing={missing}
      totalValue={deckCardsValue(deckCards ?? [], !!deck.is_test, ownedByName)}
      valueHistory={valueHistory ?? []}
      folders={labelFolders(folders ?? [])}
      initialTab={searchParams?.tab}
    />
  );
}
