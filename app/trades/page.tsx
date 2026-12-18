import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { uniqueFriends } from "@/lib/friends";
import { TradesClient } from "@/components/TradesClient";

export default async function TradesPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: trades } = await supabase.rpc("my_trades");
  const { data: friendships } = await supabase.rpc("my_friendships");

  // Mein Bestand der Drucke, die ich in offenen/vereinbarten Trades geben soll (Überbuchungs-Hinweis)
  type Row = { status: string; items: { from_user_id: string; scryfall_id: string | null }[] | null };
  const giveIds = Array.from(
    new Set(
      ((trades ?? []) as Row[])
        .filter((t) => t.status === "pending" || t.status === "accepted")
        .flatMap((t) => (t.items ?? []).filter((i) => i.from_user_id === user.id && i.scryfall_id).map((i) => i.scryfall_id as string)),
    ),
  );
  const { data: owned } = giveIds.length
    ? await supabase.from("cards").select("scryfall_id, foil, quantity").eq("user_id", user.id).in("scryfall_id", giveIds)
    : { data: [] };

  const friends = uniqueFriends(friendships ?? []).map((f) => ({ id: f.other_user_id, email: f.other_user_email }));

  return (
    <TradesClient
      currentUserId={user.id}
      trades={trades ?? []}
      friends={friends}
      owned={owned ?? []}
    />
  );
}
