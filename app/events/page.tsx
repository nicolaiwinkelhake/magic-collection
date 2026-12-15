import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { uniqueFriends } from "@/lib/friends";
import { EventsClient } from "@/components/EventsClient";
import type { EventRow } from "@/lib/events";

export default async function EventsPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: events }, { data: friendships }] = await Promise.all([
    supabase.rpc("my_events"),
    supabase.rpc("my_friendships"),
  ]);
  const friends = uniqueFriends(friendships ?? []).map((f) => ({ id: f.other_user_id, email: f.other_user_email }));

  return <EventsClient me={user.id} events={(events ?? []) as EventRow[]} friends={friends} />;
}
