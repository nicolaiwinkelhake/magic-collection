import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { FriendsClient } from "@/components/FriendsClient";

export default async function FriendsPage({ searchParams }: { searchParams: { code?: string } }) {
  const code = typeof searchParams.code === "string" ? searchParams.code.slice(0, 20) : "";
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Einladungslink ohne Anmeldung: nach dem Login hierher zurück
  if (!user) redirect(code ? `/login?next=${encodeURIComponent(`/friends?code=${code}`)}` : "/login");

  const { data: friendships } = await supabase.rpc("my_friendships");

  // Wem habe ich meine Sammlung freigegeben?
  const { data: shares } = await supabase
    .from("collection_shares")
    .select("viewer_id")
    .eq("owner_id", user.id);

  const sharedWith = (shares ?? []).map((s) => s.viewer_id);

  return <FriendsClient friendships={friendships ?? []} sharedWith={sharedWith} initialCode={code} />;
}
